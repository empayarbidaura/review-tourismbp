<?php
/* Halaman tempahan pelanggan: review.tourismbp.com */
require __DIR__ . '/app/lib.php';
security_headers();
header('Cache-Control: no-store');

$boot = ['catalog' => catalog(), 'taken' => taken_map(), 'cfg' => cfg()];
$q = $_GET;
if (!empty($q['kod']) && !empty($q['a'])
  && preg_match('/^TBP-\d{6}-[A-Z0-9]{4}$/', (string)$q['kod'])
  && preg_match('/^[a-z0-9]{6,12}$/', (string)($q['t'] ?? ''))
  && in_array($q['a'], ['sah', 'tukar'], true)) {
  $boot['respond'] = ['kod' => $q['kod'], 'tok' => $q['t'], 'a' => $q['a']];
}
$json = str_replace('<', '<', json_encode($boot, JSON_UNESCAPED_UNICODE));
$html = (string)file_get_contents(__DIR__ . '/app/client.html');
$html = str_replace('/*__BOOT__*/null', $json, $html);
$html = str_replace('<head>', "<head>\n<link rel=\"icon\" type=\"image/png\" href=\"/favicon.png\">", $html);
echo $html;
