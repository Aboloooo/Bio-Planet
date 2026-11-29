<?php
// Kiosk screen settings (rotation + size, 1 = "100 %"), kept in storage/display.json so they
// survive reboots, browser resets and restores. Used by kiosk.html.
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

$storageDirectory = getenv('BIOPLANET_DATA_DIR') ?: __DIR__ . DIRECTORY_SEPARATOR . 'storage';
$file = rtrim($storageDirectory, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR . 'display.json';

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $saved = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    if (!is_array($saved)) {
        echo json_encode(['saved' => false, 'rotation' => 0, 'size' => 1]);
        exit;
    }
    // Files from before the 80 % base have "scale" only: keep the rotation, reset the size
    echo json_encode(['saved' => true, 'rotation' => $saved['rotation'] ?? 0, 'size' => $saved['size'] ?? 1]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    header('Allow: GET, POST');
    echo json_encode(['success' => false]);
    exit;
}

// Only the kiosk page sends this header; plain cross-site form posts cannot.
if (($_SERVER['HTTP_X_BIOPLANET'] ?? '') !== '1'
    || stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
    http_response_code(403);
    echo json_encode(['success' => false]);
    exit;
}

$raw = file_get_contents('php://input', false, null, 0, 1024);
$data = json_decode((string)$raw, true);
$rotation = (int)($data['rotation'] ?? -1);
$size = round((float)($data['size'] ?? 0), 1);
if (!in_array($rotation, [0, 90, 180, 270], true) || $size < 0.7 || $size > 1.5) {
    http_response_code(422);
    echo json_encode(['success' => false]);
    exit;
}

if (!is_dir($storageDirectory) && !mkdir($storageDirectory, 0750, true) && !is_dir($storageDirectory)) {
    http_response_code(500);
    echo json_encode(['success' => false]);
    exit;
}
$tmp = $file . '.tmp.' . getmypid();
$ok = file_put_contents($tmp, json_encode(['rotation' => $rotation, 'size' => $size]) . PHP_EOL, LOCK_EX) !== false
    && rename($tmp, $file);
if (!$ok) {
    @unlink($tmp);
    http_response_code(500);
}
echo json_encode(['success' => $ok]);
