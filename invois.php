<?php
/* Invois tempahan: /invois.php?kod=TBP-…&t=<token>. Tekan "Simpan PDF" untuk muat turun. */
require __DIR__ . '/app/lib.php';
security_headers();
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

$kod = (string)($_GET['kod'] ?? ''); $tok = (string)($_GET['t'] ?? '');
$r = null;
if (preg_match('/^TBP-\d{6}-[A-Z0-9]{4}$/', $kod)) {
  $st = db()->prepare('SELECT data FROM permohonan WHERE kod=?'); $st->execute([$kod]);
  $row = $st->fetchColumn();
  if ($row !== false) { $x = json_decode((string)$row, true); if (!empty($x['itok']) && hash_equals($x['itok'], $tok)) $r = $x; }
}
if (!$r) { http_response_code(404); echo '<!DOCTYPE html><meta charset="utf-8"><p style="font-family:sans-serif">Invois tidak dijumpai.</p>'; exit; }

$cat = null;
foreach (catalog() as $c) if ($c['set'] === $r['set'] && $c['pakej'] === $r['pakej']) { $cat = $c; break; }
$en = ($r['bahasa'] ?? '') === 'en';
$b = cfg()['bank'];
$L = $en
  ? ['title' => 'INVOICE', 'no' => 'Invoice no.', 'date' => 'Date', 'to' => 'Billed to', 'item' => 'Description', 'amt' => 'Amount (RM)', 'total' => 'Total', 'dep' => 'Deposit', 'bal' => 'Balance due on filming day', 'pay' => 'Payment details', 'film' => 'Filming date', 'slot' => 'Time slot', 'st' => 'Deposit status', 'paid' => 'Receipt uploaded – pending verification', 'unpaid' => 'Not yet paid', 'note' => 'The deposit is deducted from the package price. This booking is confirmed once the deposit has been verified by TourismBP.', 'payNote' => 'For the deposit or full payment. Please send proof of payment once paid.', 'print' => 'Save PDF / Print']
  : ['title' => 'INVOIS', 'no' => 'No. invois', 'date' => 'Tarikh', 'to' => 'Kepada', 'item' => 'Butiran', 'amt' => 'Jumlah (RM)', 'total' => 'Jumlah', 'dep' => 'Deposit', 'bal' => 'Baki pada hari penggambaran', 'pay' => 'Maklumat pembayaran', 'film' => 'Tarikh penggambaran', 'slot' => 'Slot masa', 'st' => 'Status deposit', 'paid' => 'Resit dimuat naik – menunggu semakan', 'unpaid' => 'Belum dibayar', 'note' => 'Deposit ditolak daripada harga pakej. Tempahan disahkan selepas deposit disemak oleh pihak TourismBP.', 'payNote' => 'Untuk deposit atau bayaran penuh. Sila hantar bukti pembayaran sebaik sahaja pembayaran dibuat.', 'print' => 'Simpan PDF / Cetak'];
$d = (new DateTime($r['masaHantar']))->setTimezone(new DateTimeZone(TBP_TZ))->format('d/m/Y');
$pk = $r['pakej'] === 'Subscription' ? 'Subscription' : ($en ? 'Package ' : 'Pakej ') . $r['pakej'];
$sub = $cat ? (($en ? 'Promotion on ' : 'Promosi di platform ') . implode(' + ', $cat['platform']) . ' · ' . $cat['followers'] . ' followers · ' . implode(' · ', array_map(function ($i) use ($en) { return $en ? $i['en'] : $i['ms']; }, $cat['items']))) : '';
$money = function ($n) { return number_format((float)$n, 2, '.', ','); };
$slots = $en ? SLOT_EN : SLOT_MS;
$logo = trim((string)file_get_contents(__DIR__ . '/app/logo.b64'));
?><!DOCTYPE html>
<html lang="<?= $en ? 'en' : 'ms' ?>"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= esc($L['title'] . ' ' . $r['kod']) ?> · Tourism Batu Pahat</title>
<link rel="icon" type="image/png" href="/favicon.png">
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#1E1A1B;font-size:13px;margin:0;background:#F3EFEA}
.page{max-width:760px;margin:24px auto;background:#fff;padding:32px;border-radius:10px;box-shadow:0 2px 12px rgba(0,0,0,.06)}
table{width:100%;border-collapse:collapse}.muted{color:#6F6663}.sm{font-size:11px}
.items th{text-align:left;padding:8px 10px;background:#F7F3EE}.items th:last-child,.items td:last-child{text-align:right}
.items td{padding:8px 10px;border-bottom:1px solid #E8E0D8}.b{font-weight:bold}
.bar{height:3px;background:#F1220F;margin:14px 0}.pay{margin-top:18px;padding:12px;background:#F7F3EE;border-radius:6px}
.tools{max-width:760px;margin:16px auto 0;text-align:right}
.tools button{font:600 14px Arial,sans-serif;background:#F1220F;color:#fff;border:0;border-radius:8px;padding:10px 16px;cursor:pointer}
@media print{body{background:#fff}.page{box-shadow:none;margin:0;max-width:none;padding:8px}.tools{display:none}}
</style></head><body>
<div class="tools"><button type="button" onclick="window.print()"><?= esc($L['print']) ?></button></div>
<div class="page">
<table><tr><td><img src="data:image/png;base64,<?= $logo ?>" alt="Tourism Batu Pahat" style="height:60px"></td>
<td style="text-align:right"><div style="font-size:26px;font-weight:bold;color:#F1220F"><?= esc($L['title']) ?></div><div><?= esc($L['no']) ?>: <b><?= esc($r['kod']) ?></b></div><div><?= esc($L['date']) ?>: <?= $d ?></div></td></tr></table>
<div class="muted" style="margin-top:6px">Tourism Batu Pahat · 18A, Jalan Flora Utama, Taman Flora Utama, 83000 Batu Pahat, Johor · tourismbp24@gmail.com · 019-790 0371</div>
<div class="bar"></div>
<table><tr><td style="vertical-align:top;width:55%"><div class="muted sm"><?= esc($L['to']) ?></div><div class="b" style="font-size:14px"><?= esc($r['bisnes']) ?></div><div><?= esc($r['nama']) ?></div><div><?= esc($r['telefon']) ?><?= $r['emel'] ? ' · ' . esc($r['emel']) : '' ?></div><div><?= esc($r['lokasi']) ?></div></td>
<td style="vertical-align:top"><div class="muted sm"><?= esc($L['film']) ?></div><div class="b"><?= esc(implode('/', array_reverse(explode('-', $r['tarikh'])))) ?></div><div class="muted sm" style="margin-top:6px"><?= esc($L['slot']) ?></div><div class="b"><?= esc($slots[$r['slot']] ?? '') ?></div></td></tr></table>
<table class="items" style="margin-top:16px"><tr><th><?= esc($L['item']) ?></th><th><?= esc($L['amt']) ?></th></tr>
<tr><td>Paid Review – <?= esc($r['kategori'] . ' · ' . $pk) ?><br><span class="muted sm"><?= esc($sub) ?></span></td><td><?= $money($r['harga']) ?></td></tr>
<tr><td class="b"><?= esc($L['total']) ?></td><td class="b"><?= $money($r['harga']) ?></td></tr>
<tr><td><?= esc($L['dep'] . ' (' . $L['st'] . ': ' . ($r['resit'] ? $L['paid'] : $L['unpaid']) . ')') ?></td><td>- <?= $money($r['deposit']) ?></td></tr>
<tr><td class="b"><?= esc($L['bal']) ?></td><td class="b"><?= $money($r['baki']) ?></td></tr></table>
<div class="pay"><b><?= esc($L['pay']) ?></b><br><?= esc($b['name'] . ' · ' . $b['accName'] . ' · ' . $b['no']) ?><br><?= esc($L['payNote']) ?></div>
<p class="muted" style="margin-top:14px"><?= esc($L['note']) ?></p>
</div></body></html>
