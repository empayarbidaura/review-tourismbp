<?php
/* API awam untuk halaman pelanggan: hantar tempahan & maklum balas H-2 */
require __DIR__ . '/app/lib.php';
security_headers();
if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['ok' => false, 'error' => 'method'], 405);

$a = (string)($_GET['a'] ?? '');
$p = json_in();
$ip = client_ip();

function lock(): void { db()->exec('BEGIN IMMEDIATE'); }
function unlock(): void { db()->exec('COMMIT'); }

if ($a === 'submitBooking') {
  if (!rate_ok("book:$ip", 8, 3600)) json_out(['ok' => false, 'error' => 'rate']);
  $cat = null;
  foreach (catalog() as $c) if ($c['set'] === ($p['set'] ?? '') && $c['pakej'] === ($p['pakej'] ?? '')) { $cat = $c; break; }
  $slot = (string)($p['slot'] ?? ''); $tarikh = (string)($p['tarikh'] ?? '');
  if (!$cat || !isset(SLOT_MS[$slot]) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $tarikh)) json_out(['ok' => false, 'error' => 'invalid']);
  $f = [];
  foreach (['bisnes', 'nama', 'telefon', 'lokasi'] as $k) $f[$k] = trim(mb_substr((string)($p[$k] ?? ''), 0, 300));
  if (in_array('', $f, true)) json_out(['ok' => false, 'error' => 'invalid']);
  if ($tarikh < tomorrow() || hari_tutup($tarikh)) json_out(['ok' => false, 'error' => 'invalid']);

  lock();
  try {
    if (slot_taken($tarikh, $slot)) { unlock(); json_out(['ok' => false, 'taken' => true, 'takenMap' => taken_map()]); }
    $kod = new_kod('TBP-');
    $dep = min((int)cfg()['deposit'], (int)$cat['harga']);
    $rec = [
      'kod' => $kod, 'masaHantar' => gmdate('Y-m-d\TH:i:s.v\Z'), 'status' => 'Baru',
      'set' => $cat['set'], 'kategori' => $cat['kategori'] ?? ($cat['set'] === 'Set 2' ? 'Service' : 'FnB'), 'pakej' => $cat['pakej'],
      'harga' => (int)$cat['harga'], 'deposit' => $dep, 'baki' => (int)$cat['harga'] - $dep,
      'tarikh' => $tarikh, 'slot' => $slot,
      'bisnes' => $f['bisnes'], 'jenis' => mb_substr((string)($p['jenis'] ?? ''), 0, 80), 'nama' => $f['nama'], 'telefon' => $f['telefon'],
      'emel' => mb_substr((string)($p['emel'] ?? ''), 0, 120), 'lokasi' => $f['lokasi'], 'sosial' => mb_substr((string)($p['sosial'] ?? ''), 0, 120),
      'nota' => mb_substr((string)($p['nota'] ?? ''), 0, 1000), 'bahasa' => ($p['bahasa'] ?? '') === 'en' ? 'en' : 'ms',
      'resit' => '', 'invois' => '', 'itok' => rnd(16),
    ];
    $r = $p['resit'] ?? null;
    if (is_array($r) && !empty($r['data']) && strlen((string)$r['data']) < 7500000) {
      $bin = base64_decode((string)$r['data'], true);
      $mime = (string)($r['mime'] ?? '');
      $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/heic' => 'heic', 'application/pdf' => 'pdf'][$mime] ?? 'bin';
      if ($bin !== false) {
        $fn = $kod . '-resit-' . rnd(6) . '.' . $ext;
        if (file_put_contents(data_dir() . '/resit/' . $fn, $bin) !== false) $rec['resit'] = 'fail.php?f=' . rawurlencode($fn);
      }
    }
    $rec['invois'] = '/invois.php?kod=' . $kod . '&t=' . $rec['itok'];
    permohonan_add($rec);
    unlock();
  } catch (Throwable $e) { try { db()->exec('ROLLBACK'); } catch (Throwable $e2) {} json_out(['ok' => false, 'error' => 'server'], 500); }
  json_out(['ok' => true, 'kod' => $kod, 'invoiceUrl' => $rec['invois'], 'takenMap' => taken_map()]);
}

if ($a === 'submitResponse') {
  if (!rate_ok("resp:$ip", 20, 3600)) json_out(['ok' => false, 'error' => 'rate']);
  $kod = (string)($p['kod'] ?? ''); $tok = (string)($p['tok'] ?? ''); $aksi = (string)($p['aksi'] ?? '');
  if (!preg_match('/^TBP-\d{6}-[A-Z0-9]{4}$/', $kod) || !preg_match('/^[a-z0-9]{6,12}$/', $tok) || !in_array($aksi, ['sah', 'tukar'], true)) json_out(['ok' => false, 'error' => 'invalid']);
  $rec = ['jenisRekod' => 'maklumbalas', 'kod' => 'MB-' . (new DateTime('now', new DateTimeZone(TBP_TZ)))->format('ymdHis') . '-' . rnd(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'), 'ref' => $kod, 'tok' => $tok, 'aksi' => $aksi,
    'nota' => mb_substr((string)($p['nota'] ?? ''), 0, 500), 'masaHantar' => gmdate('Y-m-d\TH:i:s.v\Z')];
  lock();
  try {
    if ($aksi === 'tukar') {
      $slot = (string)($p['slot'] ?? ''); $tarikh = (string)($p['tarikh'] ?? '');
      if (!isset(SLOT_MS[$slot]) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $tarikh) || $tarikh < tomorrow() || hari_tutup($tarikh)) { unlock(); json_out(['ok' => false, 'error' => 'invalid']); }
      if (slot_taken($tarikh, $slot)) { unlock(); json_out(['ok' => false, 'taken' => true, 'takenMap' => taken_map()]); }
      $rec['tarikh'] = $tarikh; $rec['slot'] = $slot;
    } else {
      foreach (permohonan_all() as $x) if (($x['jenisRekod'] ?? '') === 'maklumbalas' && $x['aksi'] === 'sah' && $x['ref'] === $kod) { unlock(); json_out(['ok' => true, 'dup' => true]); }
    }
    permohonan_add($rec);
    unlock();
  } catch (Throwable $e) { try { db()->exec('ROLLBACK'); } catch (Throwable $e2) {} json_out(['ok' => false, 'error' => 'server'], 500); }
  json_out(['ok' => true, 'takenMap' => taken_map()]);
}

json_out(['ok' => false, 'error' => 'unknown'], 404);
