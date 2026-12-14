<?php
/* Sistem Admin TourismBP: review.tourismbp.com/admin (log masuk diperlukan) */
require dirname(__DIR__) . '/app/lib.php';
security_headers();
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
start_session();

$err = ''; $mode = users_count() === 0 ? 'setup' : 'login';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $act = (string)($_POST['act'] ?? '');
  if (!hash_equals($_SESSION['csrf'], (string)($_POST['csrf'] ?? ''))) { $err = 'Sesi tamat. Sila cuba lagi.'; }
  elseif ($act === 'logout') { $_SESSION = []; session_regenerate_id(true); header('Location: ./'); exit; }
  elseif ($act === 'setup' && $mode === 'setup') {
    $u = trim((string)($_POST['u'] ?? '')); $pw = (string)($_POST['p'] ?? ''); $pw2 = (string)($_POST['p2'] ?? ''); $code = strtoupper(trim((string)($_POST['code'] ?? '')));
    if (!rate_ok('setup:' . client_ip(), 10, 3600)) $err = 'Terlalu banyak cubaan. Cuba lagi dalam sejam.';
    elseif (!hash_equals(setup_code(), $code)) $err = 'Kod persediaan tidak sah.';
    elseif (!preg_match('/^[A-Za-z0-9_.\-]{3,32}$/', $u)) $err = 'ID pengguna 3–32 aksara (huruf, nombor, . _ -).';
    elseif (strlen($pw) < 10) $err = 'Kata laluan sekurang-kurangnya 10 aksara.';
    elseif ($pw !== $pw2) $err = 'Kata laluan tidak sepadan.';
    else {
      db()->prepare('INSERT INTO users(username,hash,created_at) VALUES(?,?,?)')->execute([$u, password_hash($pw, PASSWORD_DEFAULT), gmdate('c')]);
      @unlink(data_dir() . '/kod-persediaan.txt');
      session_regenerate_id(true); $_SESSION['uid'] = (int)db()->lastInsertId(); $_SESSION['user'] = $u; $_SESSION['seen'] = time();
      header('Location: ./'); exit;
    }
  } elseif ($act === 'login' && $mode === 'login') {
    $u = trim((string)($_POST['u'] ?? '')); $pw = (string)($_POST['p'] ?? '');
    if (!rate_ok('login:' . client_ip(), 8, 900) || !rate_ok('loginu:' . strtolower($u), 10, 900)) $err = 'Terlalu banyak cubaan. Tunggu 15 minit.';
    else {
      $st = db()->prepare('SELECT id, hash FROM users WHERE username=?'); $st->execute([$u]); $row = $st->fetch();
      if ($row && password_verify($pw, $row['hash'])) {
        session_regenerate_id(true); $_SESSION['uid'] = (int)$row['id']; $_SESSION['user'] = $u; $_SESSION['seen'] = time();
        header('Location: ./'); exit;
      }
      usleep(400000); $err = 'ID pengguna atau kata laluan salah.';
    }
  }
}

if (logged_in()) {
  $html = (string)file_get_contents(dirname(__DIR__) . '/app/admin.html');
  $shim = (string)file_get_contents(dirname(__DIR__) . '/app/shim.js');
  $vars = '<script>window.TBP_CSRF=' . json_encode($_SESSION['csrf']) . ';window.TBP_USER=' . json_encode($_SESSION['user'] ?? '') . ';</script>';
  $html = str_replace('<head>', "<head>\n<link rel=\"icon\" type=\"image/png\" href=\"/favicon.png\">", $html);
  $pos = strpos($html, '<script>');
  $dir = (string)@file_get_contents(dirname(__DIR__) . '/app/direktori.js');
  $html = str_replace('</body>', "<script>\n" . $dir . "\n</script>\n</body>", $html);
  echo substr($html, 0, $pos) . $vars . "<script>\n" . $shim . "\n</script>\n" . substr($html, $pos);
  exit;
}
if ($mode === 'setup') setup_code();
?><!DOCTYPE html>
<html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Log masuk · Sistem Admin TourismBP</title>
<link rel="icon" type="image/png" href="/favicon.png">
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Montserrat:wght@400;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F3EFEA;font-family:Montserrat,system-ui,sans-serif;color:#1E1A1B;padding:20px}
.card{background:#fff;border-radius:16px;box-shadow:0 8px 30px rgba(30,26,27,.08);padding:28px;width:100%;max-width:380px}
.top{display:flex;align-items:center;gap:12px;margin-bottom:18px}.top img{width:44px;height:44px;border-radius:10px}
h1{font-family:Anton,sans-serif;font-weight:400;font-size:24px;letter-spacing:.3px;margin:0;line-height:1.1}h1 small{display:block;font:600 12px Montserrat,sans-serif;color:#6F6663;letter-spacing:0}
label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px}input{width:100%;font:500 15px Montserrat,sans-serif;padding:11px 12px;border:1.5px solid #E2D8CF;border-radius:10px;background:#FFFDFB}
input:focus{outline:none;border-color:#F1220F;box-shadow:0 0 0 3px rgba(241,34,15,.12)}
button{margin-top:20px;width:100%;font:700 15px Montserrat,sans-serif;background:#F1220F;color:#fff;border:0;border-radius:10px;padding:12px;cursor:pointer}
.err{background:#FDECEA;color:#A3170B;border-radius:10px;padding:10px 12px;font-size:13px;margin-bottom:4px}
.note{font-size:12.5px;color:#6F6663;line-height:1.5;margin:0 0 4px}
</style></head><body>
<form class="card" method="post" autocomplete="on">
  <div class="top"><img src="/favicon.png" alt=""><h1>Sistem Admin<small>Tourism Batu Pahat</small></h1></div>
  <?php if ($err): ?><div class="err" role="alert"><?= esc($err) ?></div><?php endif; ?>
  <input type="hidden" name="csrf" value="<?= esc($_SESSION['csrf']) ?>">
  <?php if ($mode === 'setup'): ?>
    <input type="hidden" name="act" value="setup">
    <p class="note">Persediaan kali pertama: cipta akaun admin. Kod persediaan ada dalam fail <b>kod-persediaan.txt</b> di folder data server.</p>
    <label for="code">Kod persediaan</label><input id="code" name="code" required autocomplete="off">
    <label for="u">ID pengguna</label><input id="u" name="u" required autocomplete="username" pattern="[A-Za-z0-9_.\-]{3,32}">
    <label for="p">Kata laluan (min. 10 aksara)</label><input id="p" name="p" type="password" required minlength="10" autocomplete="new-password">
    <label for="p2">Ulang kata laluan</label><input id="p2" name="p2" type="password" required minlength="10" autocomplete="new-password">
    <button type="submit">Cipta akaun & masuk</button>
  <?php else: ?>
    <input type="hidden" name="act" value="login">
    <label for="u">ID pengguna</label><input id="u" name="u" required autocomplete="username" autofocus>
    <label for="p">Kata laluan</label><input id="p" name="p" type="password" required autocomplete="current-password">
    <button type="submit">Log masuk</button>
  <?php endif; ?>
</form>
</body></html>
