<?php
/* API admin (perlu log masuk + token CSRF untuk tulisan) */
require dirname(__DIR__) . '/app/lib.php';
security_headers();
require_admin();
$a = (string)($_GET['a'] ?? '');

/* Semua dokumen + permohonan, untuk paparan admin */
if ($a === 'dump') {
  $docs = db()->query("SELECT path, coll, id, data, version FROM docs WHERE coll NOT LIKE '\\_%' ESCAPE '\\' ORDER BY path")->fetchAll();
  foreach ($docs as &$d) { $d['data'] = json_decode($d['data'], true); $d['version'] = (int)$d['version']; } unset($d);
  json_out(['ok' => true, 'docs' => $docs, 'requests' => permohonan_all(), 'user' => $_SESSION['user'] ?? '']);
}

if ($a === 'write') {
  $p = json_in(); $ops = $p['ops'] ?? [];
  if (!is_array($ops) || count($ops) > 200) json_out(['ok' => false, 'error' => 'invalid'], 400);
  $pdo = db(); $pdo->exec('BEGIN IMMEDIATE');
  try {
    foreach ($ops as $o) {
      $path = (string)($o['path'] ?? ''); $op = (string)($o['op'] ?? '');
      if (!valid_path($path) || $path[0] === '_') throw new RuntimeException('path');
      if ($op === 'delete') { doc_delete($path); continue; }
      $data = $o['data'] ?? null; if (!is_array($data)) throw new RuntimeException('data');
      if ($op === 'update' || $op === 'merge') {
        $cur = doc_get($path);
        if ($cur === null && $op === 'update') throw new RuntimeException('missing');
        $data = array_merge($cur ?? [], $data);
      } elseif ($op !== 'set') throw new RuntimeException('op');
      doc_set($path, $data);
    }
    $pdo->exec('COMMIT');
  } catch (Throwable $e) { $pdo->exec('ROLLBACK'); json_out(['ok' => false, 'error' => $e->getMessage()], 400); }
  json_out(['ok' => true]);
}

/* Kalendar yang dilihat pelanggan (slot ditutup + permohonan yang telah diproses) */
if ($a === 'kalendar') {
  $p = json_in();
  $cal = ['updatedAt' => (string)($p['updatedAt'] ?? gmdate('c')), 'blocked' => array_values(array_filter((array)($p['blocked'] ?? []), 'is_array')), 'processed' => array_values(array_map('strval', (array)($p['processed'] ?? [])))];
  doc_set('_sys/kalendar', $cal);
  json_out(['ok' => true, 'id' => 'kalendar']);
}

/* Muat turun semua data (backup) */
if ($a === 'backup') {
  $docs = [];
  foreach (db()->query('SELECT path, data FROM docs ORDER BY path')->fetchAll() as $d) $docs[$d['path']] = json_decode($d['data'], true);
  $out = ['sistem' => 'TourismBP', 'versi' => TBP_VERSION, 'dieksport' => gmdate('c'), 'docs' => $docs, 'permohonan' => permohonan_all()];
  header('Content-Type: application/json; charset=utf-8');
  header('Content-Disposition: attachment; filename="tourismbp-backup-' . date('Ymd-His') . '.json"');
  header('Cache-Control: no-store');
  echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
  exit;
}

/* Pulihkan / import: format backup ini, atau format lama { "koleksi/id": {...} } */
if ($a === 'restore') {
  $p = json_in();
  $docs = isset($p['docs']) && is_array($p['docs']) ? $p['docs'] : $p;
  $pdo = db(); $pdo->exec('BEGIN IMMEDIATE'); $n = 0; $m = 0;
  try {
    foreach ($docs as $path => $data) {
      if (!is_string($path) || !valid_path($path) || !is_array($data)) continue;
      doc_set($path, $data); $n++;
    }
    foreach ((array)($p['permohonan'] ?? []) as $r) {
      if (!is_array($r) || empty($r['kod'])) continue;
      $pdo->prepare('INSERT OR REPLACE INTO permohonan(kod,data,created_at) VALUES(?,?,?)')->execute([(string)$r['kod'], json_encode($r, JSON_UNESCAPED_UNICODE), (string)($r['masaHantar'] ?? gmdate('c'))]);
      $m++;
    }
    $pdo->exec('COMMIT');
  } catch (Throwable $e) { $pdo->exec('ROLLBACK'); json_out(['ok' => false, 'error' => 'restore'], 400); }
  json_out(['ok' => true, 'docs' => $n, 'permohonan' => $m]);
}

if ($a === 'password') {
  $p = json_in(); $old = (string)($p['old'] ?? ''); $new = (string)($p['new'] ?? '');
  if (!rate_ok('pw:' . $_SESSION['uid'], 10, 3600)) json_out(['ok' => false, 'error' => 'rate']);
  $st = db()->prepare('SELECT hash FROM users WHERE id=?'); $st->execute([$_SESSION['uid']]); $h = $st->fetchColumn();
  if (!$h || !password_verify($old, (string)$h)) json_out(['ok' => false, 'error' => 'old']);
  if (strlen($new) < 10) json_out(['ok' => false, 'error' => 'short']);
  db()->prepare('UPDATE users SET hash=? WHERE id=?')->execute([password_hash($new, PASSWORD_DEFAULT), $_SESSION['uid']]);
  session_regenerate_id(true);
  json_out(['ok' => true]);
}

/* Direktori: muatkan senarai awal (app/direktori.json). Rekod sedia ada tidak diubah. */
if ($a === 'direktori_seed') {
  $list = json_decode((string)@file_get_contents(dirname(__DIR__) . '/app/direktori.json'), true);
  if (!is_array($list)) json_out(['ok' => false, 'error' => 'seed'], 500);
  $pdo = db(); $pdo->exec('BEGIN IMMEDIATE'); $n = 0; $u = 0; $now = gmdate('c');
  try {
    foreach ($list as $r) {
      if (!is_array($r) || empty($r['id']) || empty($r['nama'])) continue;
      $path = 'direktori/' . preg_replace('/[^a-z0-9\-]/', '', (string)$r['id']);
      if (!valid_path($path)) continue;
      $cur = doc_get($path);
      if ($cur !== null) {
        /* Rekod sedia ada: hanya kemas kini sektor (10 sektor AJK) jika masih guna kategori lama */
        if (!empty($r['kategori']) && ($cur['kategori'] ?? '') !== $r['kategori'] && empty($cur['subkategori'])) {
          doc_set($path, array_merge($cur, ['kategori' => $r['kategori'], 'subkategori' => $r['subkategori'] ?? ($cur['kategori'] ?? '')]));
          $u++;
        }
        continue;
      }
      unset($r['id']);
      doc_set($path, $r + ['status' => 'baru', 'log' => [], 'createdAt' => $now, 'updatedAt' => $now]);
      $n++;
    }
    $pdo->exec('COMMIT');
  } catch (Throwable $e) { $pdo->exec('ROLLBACK'); json_out(['ok' => false, 'error' => 'seed'], 500); }
  json_out(['ok' => true, 'added' => $n, 'updated' => $u, 'total' => count($list)]);
}

json_out(['ok' => false, 'error' => 'unknown'], 404);
