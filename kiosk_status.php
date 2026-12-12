<?php
// Live state for the kiosk banner: Wi-Fi (from the Wi-Fi guard) and backup sending
// progress (from bioplanet-backup). Only reads two small files, so the kiosk can
// ask every second without slowing down. Only the kiosk screen itself may ask.
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');
if (!in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'kiosk_only']);
    exit;
}
$dir = getenv('BIOPLANET_RUN_DIR') ?: '/run/bioplanet';
function readState($path)
{
    $data = is_file($path) ? json_decode((string)@file_get_contents($path), true) : null;
    return is_array($data) ? $data : null;
}
$wifi = readState("$dir/wifi-guard.json");
// The guard rewrites its file every few seconds; an old file means it is not running
if ($wifi && (microtime(true) - ($wifi['now'] ?? 0)) > 30) {
    $wifi = null;
}
echo json_encode([
    'success' => true,
    'now' => microtime(true),
    'wifi' => $wifi,
    'backup' => readState("$dir/backup-status.json"),
]);
