<?php
// Power status for the kiosk header icon (read-only).
//
// Sources, first one found wins for the battery:
//   1. /run/bioplanet/power.json — written by a battery HAT's own tool, format:
//        {"battery": {"percent": 84, "charging": true}, "external": true}
//      ("external" = mains / USB power connected). Ignored if older than 5 minutes.
//   2. Linux battery drivers: /sys/class/power_supply/* (type Battery / Mains / USB)
// Always: Raspberry Pi under-voltage flags (power supply too weak).
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    header('Allow: GET');
    echo json_encode(['success' => false]);
    exit;
}

$root = rtrim((string)getenv('BIOPLANET_POWER_ROOT'), '/'); // for tests only

function readText($path)
{
    $value = @file_get_contents($path);
    return $value === false ? null : trim($value);
}

$battery = null;
$external = null;
$source = 'none';

// 1. File written by a battery HAT tool
$override = $root . '/run/bioplanet/power.json';
if (is_file($override) && filemtime($override) >= time() - 300) {
    $data = json_decode((string)@file_get_contents($override, false, null, 0, 4096), true);
    if (is_array($data)) {
        if (isset($data['battery']['percent']) && is_numeric($data['battery']['percent'])) {
            $battery = [
                'percent' => max(0, min(100, (int)round($data['battery']['percent']))),
                'charging' => ($data['battery']['charging'] ?? false) === true,
                'full' => false,
            ];
        }
        if (isset($data['external']) && is_bool($data['external'])) {
            $external = $data['external'];
        }
        $source = 'file';
    }
}

// 2. Linux power_supply drivers
if ($battery === null) {
    foreach (glob($root . '/sys/class/power_supply/*') ?: [] as $dir) {
        $type = readText("$dir/type");
        if ($type === 'Battery') {
            if (readText("$dir/present") === '0' || readText("$dir/scope") === 'Device') {
                continue; // absent battery, or a mouse / keyboard battery
            }
            $capacity = readText("$dir/capacity");
            if ($capacity === null || !is_numeric($capacity)) {
                continue;
            }
            $status = readText("$dir/status") ?? 'Unknown';
            $battery = [
                'percent' => max(0, min(100, (int)$capacity)),
                'charging' => $status === 'Charging',
                'full' => $status === 'Full',
            ];
            if ($external === null && in_array($status, ['Charging', 'Full'], true)) {
                $external = true;
            } elseif ($external === null && $status === 'Discharging') {
                $external = false;
            }
            $source = 'driver';
        } elseif ($type !== null && preg_match('/^(Mains|USB|USB_C|USB_PD|USB_PD_DRP|USB_DCP|USB_CDP)$/', $type)) {
            if (readText("$dir/online") === '1') {
                $external = true;
            } elseif ($external === null && readText("$dir/online") === '0') {
                $external = false;
            }
        }
    }
}

// Raspberry Pi firmware: under-voltage now (bit 0) / since boot (bit 16)
$underVoltage = false;
$underVoltageSinceBoot = false;
$throttled = readText($root . '/sys/devices/platform/soc/soc:firmware/get_throttled');
if ($throttled !== null && preg_match('/^(0x)?[0-9a-f]+$/i', $throttled)) {
    $flags = hexdec(preg_replace('/^0x/i', '', $throttled));
    $underVoltage = ($flags & 0x1) !== 0;
    $underVoltageSinceBoot = ($flags & 0x10000) !== 0;
}

echo json_encode([
    'success' => true,
    'source' => $source,
    'external' => $external,
    'battery' => $battery,
    'underVoltage' => $underVoltage,
    'underVoltageSinceBoot' => $underVoltageSinceBoot,
]);
