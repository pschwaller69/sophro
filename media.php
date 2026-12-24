<?php
declare(strict_types=1);

/* Image ou audio d'un brouillon ou d'un instant à venir (voir lib/media.php) : réservé à l'admin. */

require __DIR__ . '/lib/bootstrap.php';
require ROOT . '/lib/auth.php';
require ROOT . '/lib/media.php';

$file = (string) ($_GET['f'] ?? '');
$path = ROOT . '/uploads/' . $file;
if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|png|webp|gif|mp3|m4a|aac|ogg|wav|webm)$/', $file, $m) || !is_file($path)
    || (!media_is_public($file) && !is_admin())) {
    http_response_code(404);
    exit;
}
session_write_close();
$types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif', 'mp3' => 'audio/mpeg',
    'm4a' => 'audio/mp4', 'aac' => 'audio/aac', 'ogg' => 'audio/ogg', 'wav' => 'audio/wav', 'webm' => 'audio/webm'];
$size = (int) filesize($path);
$from = 0;
$to = $size - 1;
header('Content-Type: ' . $types[$m[1]]);
header('Cache-Control: private, no-store');
header('Accept-Ranges: bytes');
// Lecture par morceaux : indispensable pour écouter un audio sur iPhone
if (preg_match('/^bytes=(\d*)-(\d*)$/', (string) ($_SERVER['HTTP_RANGE'] ?? ''), $r) && $r[1] . $r[2] !== '') {
    if ($r[1] === '') {
        $from = max(0, $size - (int) $r[2]);
    } else {
        $from = (int) $r[1];
        $to = $r[2] === '' ? $to : min($to, (int) $r[2]);
    }
    if ($from > $to) {
        http_response_code(416);
        header("Content-Range: bytes */$size");
        exit;
    }
    http_response_code(206);
    header("Content-Range: bytes $from-$to/$size");
}
$left = $to - $from + 1;
header('Content-Length: ' . $left);
$fh = fopen($path, 'rb');
fseek($fh, $from);
while ($left > 0 && !feof($fh)) {
    $buf = (string) fread($fh, min(65536, $left));
    $left -= strlen($buf);
    echo $buf;
}
