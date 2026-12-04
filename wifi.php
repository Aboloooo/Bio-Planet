<?php
// Wi-Fi for the kiosk header (status, networks in range, connect, disconnect).
//
// Only the kiosk screen itself may use this: requests must come from the Pi
// (127.0.0.1 / ::1). Another device on the same network gets 403, so nobody can
// list the networks or change the Wi-Fi from a phone or laptop.
// The real work is done by /usr/local/bin/bioplanet-wifi (allowed via sudo).
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

function reply($data, $code = 200)
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

$remote = $_SERVER['REMOTE_ADDR'] ?? '';
if (!in_array($remote, ['127.0.0.1', '::1'], true)) {
    reply(['success' => false, 'error' => 'kiosk_only'], 403);
}

function helper(array $args, $stdin = null)
{
    $base = getenv('BIOPLANET_WIFI_CMD') ?: 'sudo -n /usr/local/bin/bioplanet-wifi';
    $cmd = $base . ' ' . implode(' ', array_map('escapeshellarg', $args));
    $proc = proc_open($cmd, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($proc)) {
        return ['success' => false, 'error' => 'failed'];
    }
    fwrite($pipes[0], $stdin === null ? '' : $stdin . "\n");
    fclose($pipes[0]);
    $out = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    proc_close($proc);
    $data = json_decode((string)$out, true);
    return is_array($data) ? $data : ['success' => false, 'error' => 'failed'];
}

set_time_limit(70);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $action = $_GET['action'] ?? 'status';
    if ($action === 'status' || $action === 'scan') {
        reply(helper([$action]));
    }
    reply(['success' => false, 'error' => 'usage'], 400);
}

if ($method !== 'POST') {
    header('Allow: GET, POST');
    reply(['success' => false], 405);
}
if (($_SERVER['HTTP_X_BIOPLANET'] ?? '') !== '1'
    || stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
    reply(['success' => false], 403);
}
$data = json_decode((string)file_get_contents('php://input', false, null, 0, 4096), true);
$action = is_array($data) ? ($data['action'] ?? '') : '';

if ($action === 'disconnect' || $action === 'stay' || $action === 'push') {
    reply(helper([$action]));
}
if ($action === 'connect') {
    $ssid = (string)($data['ssid'] ?? '');
    $password = (string)($data['password'] ?? '');
    if ($ssid === '' || strlen($ssid) > 32 || strlen($password) > 63 || preg_match('/[\x00-\x1F\x7F]/', $ssid . $password)) {
        reply(['success' => false, 'error' => 'invalid_network'], 422);
    }
    reply(helper(['connect', $ssid], $password));
}
reply(['success' => false, 'error' => 'usage'], 400);
