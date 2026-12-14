<?php
/**
 * TOURISM BATU PAHAT – Sistem Tempahan Paid Review (versi server)
 * PHP 7.4+ dengan PDO SQLite. Tiada pergantungan luar: salin folder ke mana-mana hosting dan ia berjalan.
 * Data disimpan di luar folder web (../tbp-data) jika boleh, atau ./data jika tidak.
 */
declare(strict_types=1);

const TBP_VERSION = '4.0';
const TBP_TZ = 'Asia/Kuala_Lumpur';
const SLOT_MS = ['pagi' => 'Pagi (9:00 am – 12:00 pm)', 'tghari' => 'Tengah hari (12:00 pm – 3:00 pm)', 'petang' => 'Petang (3:00 pm – 7:00 pm)'];
const SLOT_EN = ['pagi' => 'Morning (9:00 am – 12:00 pm)', 'tghari' => 'Midday (12:00 pm – 3:00 pm)', 'petang' => 'Afternoon (3:00 pm – 7:00 pm)'];

date_default_timezone_set(TBP_TZ);

/* ---------- Lokasi data ---------- */
function data_dir(): string {
  static $dir = null;
  if ($dir !== null) return $dir;
  $root = dirname(__DIR__);
  $cands = [];
  if (getenv('TBP_DATA_DIR')) $cands[] = rtrim((string)getenv('TBP_DATA_DIR'), '/');
  $cands[] = dirname($root) . '/tbp-data';   // di luar folder web (paling selamat)
  $cands[] = $root . '/data';                 // sandaran: dalam folder web, disekat oleh .htaccess
  foreach ($cands as $c) {
    if (is_dir($c) && is_writable($c)) { $dir = $c; break; }
    if (!is_dir($c) && is_writable(dirname($c)) && @mkdir($c, 0750, true)) { $dir = $c; break; }
  }
  if ($dir === null) { http_response_code(500); exit('Folder data tidak boleh ditulis.'); }
  foreach (['resit'] as $sub) if (!is_dir("$dir/$sub")) @mkdir("$dir/$sub", 0750, true);
  if (!file_exists("$dir/.htaccess")) @file_put_contents("$dir/.htaccess", "Require all denied\nDeny from all\n");
  if (!file_exists("$dir/index.html")) @file_put_contents("$dir/index.html", '');
  return $dir;
}

function db(): PDO {
  static $pdo = null;
  if ($pdo) return $pdo;
  $pdo = new PDO('sqlite:' . data_dir() . '/tbp.sqlite');
  $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
  $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
  $pdo->exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=8000; PRAGMA foreign_keys=ON;');
  $pdo->exec('CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, coll TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)');
  $pdo->exec('CREATE INDEX IF NOT EXISTS docs_coll ON docs(coll)');
  $pdo->exec('CREATE TABLE IF NOT EXISTS permohonan (kod TEXT PRIMARY KEY, data TEXT NOT NULL, created_at TEXT NOT NULL)');
  $pdo->exec('CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL)');
  $pdo->exec('CREATE TABLE IF NOT EXISTS hits (k TEXT NOT NULL, ts INTEGER NOT NULL)');
  $pdo->exec('CREATE INDEX IF NOT EXISTS hits_k ON hits(k, ts)');
  return $pdo;
}

/* ---------- Dokumen (koleksi/id) ---------- */
function valid_path(string $p): bool { return (bool)preg_match('#^[A-Za-z0-9_\-]+/[A-Za-z0-9_\-.%]+$#', $p) && strlen($p) <= 200; }
function doc_get(string $path): ?array {
  $st = db()->prepare('SELECT data FROM docs WHERE path=?'); $st->execute([$path]);
  $r = $st->fetchColumn(); return $r === false ? null : json_decode((string)$r, true);
}
function doc_set(string $path, array $data): void {
  [$coll, $id] = explode('/', $path, 2);
  $st = db()->prepare('INSERT INTO docs(path,coll,id,data,version,updated_at) VALUES(?,?,?,?,1,?)
    ON CONFLICT(path) DO UPDATE SET data=excluded.data, version=docs.version+1, updated_at=excluded.updated_at');
  $st->execute([$path, $coll, $id, json_encode($data, JSON_UNESCAPED_UNICODE), gmdate('c')]);
}
function doc_delete(string $path): void { db()->prepare('DELETE FROM docs WHERE path=?')->execute([$path]); }

/* ---------- Tetapan & katalog ---------- */
function cfg(): array {
  $c = doc_get('_sys/klien') ?: [];
  $def = [
    'whatsapp' => '60197900371', 'deposit' => 50,
    'bank' => ['name' => 'Maybank', 'accName' => 'Persatuan Pelancongan Rekreasi Warisan', 'no' => '551463139879'],
    'tutupHari' => [0, 6], 'videos' => [], 'photos' => new stdClass(),
  ];
  return array_replace($def, array_intersect_key($c, $def));
}
function catalog(): array {
  $c = doc_get('_sys/katalog');
  if ($c && !empty($c['items'])) return $c['items'];
  return json_decode((string)file_get_contents(__DIR__ . '/catalog.json'), true);
}
function hari_tutup(string $ds): bool {
  $d = DateTime::createFromFormat('!Y-m-d', $ds, new DateTimeZone(TBP_TZ));
  return !$d || in_array((int)$d->format('w'), cfg()['tutupHari'], true);
}
function tomorrow(): string { return (new DateTime('tomorrow', new DateTimeZone(TBP_TZ)))->format('Y-m-d'); }

/* ---------- Permohonan & slot ---------- */
function permohonan_all(): array {
  $rows = db()->query('SELECT data FROM permohonan ORDER BY created_at')->fetchAll(PDO::FETCH_COLUMN);
  return array_map(function ($r) { return json_decode((string)$r, true); }, $rows);
}
function permohonan_add(array $rec): void {
  db()->prepare('INSERT INTO permohonan(kod,data,created_at) VALUES(?,?,?)')->execute([$rec['kod'], json_encode($rec, JSON_UNESCAPED_UNICODE), $rec['masaHantar']]);
}
/* Slot yang diambil: kalendar yang diterbitkan oleh admin + permohonan baharu yang belum diproses */
function taken_map() {
  $kal = doc_get('_sys/kalendar') ?: ['blocked' => [], 'processed' => []];
  $processed = array_flip($kal['processed'] ?? []);
  $map = [];
  $add = function ($d, $s) use (&$map) {
    if (!$d) return;
    if ($s === 'all') { $map[$d] = 'all'; return; }
    if (($map[$d] ?? null) === 'all') return;
    $map[$d] = $map[$d] ?? [];
    if (!in_array($s, $map[$d], true)) $map[$d][] = $s;
  };
  foreach ($kal['blocked'] ?? [] as $b) $add($b['tarikh'] ?? '', $b['slot'] ?? '');
  foreach (permohonan_all() as $r) {
    if (($r['jenisRekod'] ?? '') === 'maklumbalas') continue;
    if (!isset($processed[$r['kod']]) && ($r['status'] ?? '') !== 'Batal') $add($r['tarikh'] ?? '', $r['slot'] ?? '');
  }
  foreach ($map as $d => $v) if ($v !== 'all' && count($v) >= 3) $map[$d] = 'all';
  return $map ?: new stdClass();
}
function slot_taken(string $tarikh, string $slot): bool {
  $m = (array)taken_map(); $t = $m[$tarikh] ?? null;
  return $t === 'all' || (is_array($t) && in_array($slot, $t, true));
}

/* ---------- Utiliti ---------- */
function rnd(int $n, string $abc = 'abcdefghjkmnpqrstuvwxyz23456789'): string {
  $s = ''; for ($i = 0; $i < $n; $i++) $s .= $abc[random_int(0, strlen($abc) - 1)]; return $s;
}
function new_kod(string $prefix): string {
  return $prefix . (new DateTime('now', new DateTimeZone(TBP_TZ)))->format('ymd') . '-' . rnd(4, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
}
function esc($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
function json_out($x, int $code = 200): void {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($x, JSON_UNESCAPED_UNICODE);
  exit;
}
function json_in(): array {
  $raw = file_get_contents('php://input');
  if ($raw === false || strlen($raw) > 9000000) json_out(['ok' => false, 'error' => 'too_large'], 413);
  $j = json_decode($raw, true); return is_array($j) ? $j : [];
}
function client_ip(): string { return substr((string)($_SERVER['REMOTE_ADDR'] ?? '0'), 0, 64); }
/* Had kekerapan: true jika masih dibenarkan */
function rate_ok(string $key, int $max, int $windowSec): bool {
  $now = time(); $pdo = db();
  $pdo->prepare('DELETE FROM hits WHERE ts < ?')->execute([$now - 86400]);
  $st = $pdo->prepare('SELECT COUNT(*) FROM hits WHERE k=? AND ts>=?'); $st->execute([$key, $now - $windowSec]);
  if ((int)$st->fetchColumn() >= $max) return false;
  $pdo->prepare('INSERT INTO hits(k,ts) VALUES(?,?)')->execute([$key, $now]);
  return true;
}
function base_url(): string {
  $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
  return ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
}
function security_headers(): void {
  header('X-Content-Type-Options: nosniff');
  header('Referrer-Policy: strict-origin-when-cross-origin');
  header('X-Frame-Options: SAMEORIGIN');
}

/* ---------- Sesi admin ---------- */
function start_session(): void {
  if (session_status() === PHP_SESSION_ACTIVE) return;
  $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
  session_name('tbpadmin');
  session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Strict']);
  $sp = data_dir() . '/sesi';
  if (!is_dir($sp)) @mkdir($sp, 0700, true);
  if (is_dir($sp) && is_writable($sp)) session_save_path($sp);
  session_start();
  if (!empty($_SESSION['uid']) && (time() - (int)($_SESSION['seen'] ?? 0)) > 12 * 3600) { $_SESSION = []; session_regenerate_id(true); }
  if (!empty($_SESSION['uid'])) $_SESSION['seen'] = time();
  if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
}
function logged_in(): bool { start_session(); return !empty($_SESSION['uid']); }
function require_admin(): void {
  if (!logged_in()) json_out(['ok' => false, 'error' => 'login'], 401);
  if ($_SERVER['REQUEST_METHOD'] !== 'GET' && !hash_equals($_SESSION['csrf'], (string)($_SERVER['HTTP_X_CSRF'] ?? ''))) json_out(['ok' => false, 'error' => 'csrf'], 403);
}
function users_count(): int { return (int)db()->query('SELECT COUNT(*) FROM users')->fetchColumn(); }
function setup_code(): string {
  $f = data_dir() . '/kod-persediaan.txt';
  if (!file_exists($f)) file_put_contents($f, rnd(10, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') . "\n");
  return trim((string)file_get_contents($f));
}
