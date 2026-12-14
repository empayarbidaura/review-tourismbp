<?php
/* Papar resit yang dimuat naik pelanggan (admin sahaja) */
require dirname(__DIR__) . '/app/lib.php';
security_headers();
if (!logged_in()) { http_response_code(401); exit('Sila log masuk.'); }
$f = basename((string)($_GET['f'] ?? ''));
$path = data_dir() . '/resit/' . $f;
if (!preg_match('/^TBP-\d{6}-[A-Z0-9]{4}-resit-[a-z0-9]{6}\.(jpg|png|webp|heic|pdf|bin)$/', $f) || !is_file($path)) { http_response_code(404); exit('Fail tidak dijumpai.'); }
$types = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'heic' => 'image/heic', 'pdf' => 'application/pdf', 'bin' => 'application/octet-stream'];
$ext = pathinfo($f, PATHINFO_EXTENSION);
header('Content-Type: ' . $types[$ext]);
header('Content-Disposition: ' . ($ext === 'bin' ? 'attachment' : 'inline') . '; filename="' . $f . '"');
header('Cache-Control: private, no-store');
header("Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
readfile($path);
