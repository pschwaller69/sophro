<?php
declare(strict_types=1);

require dirname(__DIR__) . '/lib/bootstrap.php';
require ROOT . '/lib/auth.php';
require ROOT . '/lib/backup.php';
require ROOT . '/lib/layout.php';

require_admin();

$error = null;
$msg = null;
$codes = null;
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    check_csrf();
    $action = (string) ($_POST['action'] ?? '');
    if ($action === 'backup') {
        try {
            $zip = full_backup();
            admin_log('Sauvegarde téléchargée');
            session_write_close();
            header('Content-Type: application/zip');
            header('Content-Disposition: attachment; filename="sophro-sauvegarde-' . date('Y-m-d') . '.zip"');
            header('Content-Length: ' . filesize($zip));
            while (ob_get_level()) {
                ob_end_clean();
            }
            readfile($zip);
            unlink($zip);
            exit;
        } catch (Throwable $e) {
            error_log('sauvegarde: ' . $e->getMessage());
            $error = 'La sauvegarde n’a pas pu être préparée : ' . ($e instanceof RuntimeException && !$e instanceof PDOException ? $e->getMessage() : 'erreur du serveur.');
        }
    } elseif ($action === 'start' && !twofa_enabled()) {
        $_SESSION['totp_new'] = base32_encode(random_bytes(20));
    } elseif ($action === 'confirm' && !twofa_enabled() && !empty($_SESSION['totp_new'])) {
        $step = totp_match($_SESSION['totp_new'], (string) ($_POST['code'] ?? ''));
        if ($step === null) {
            $error = 'Ce code n’est pas le bon. Vérifiez l’heure du téléphone et réessayez.';
        } else {
            $codes = twofa_enable($_SESSION['totp_new'], $step);
            login_session(); // les autres appareils devront se reconnecter avec un code
            unset($_SESSION['totp_new']);
            admin_log('Double authentification activée');
        }
    } elseif ($action === 'cancel') {
        unset($_SESSION['totp_new']);
    } elseif ($action === 'disable' && twofa_enabled()) {
        if (!rate_ok('login', LOGIN_MAX_FAILURES, LOGIN_WINDOW)) {
            $error = 'Trop d’essais. Réessayez dans 15 minutes.';
        } elseif (!password_verify((string) ($_POST['password'] ?? ''), admin_hash())) {
            $error = 'Le mot de passe est incorrect.';
        } else {
            rate_reset('login');
            twofa_disable();
            login_session();
            admin_log('Double authentification désactivée');
            $msg = 'La double authentification est désactivée.';
        }
    }
}
$new = twofa_enabled() ? '' : (string) ($_SESSION['totp_new'] ?? '');

page_head(['title' => 'Sécurité', 'noindex' => true], 'admin');
?>
<header class="site-header">
  <a href="/admin/" class="brand"><img src="/assets/icon.svg" alt="" width="36" height="36"><span>Administration</span></a>
  <nav><a href="/admin/">← Retour</a></nav>
</header>
<main class="wrap">
  <h1 class="admin-title">Sécurité et sauvegarde</h1>
  <?php if ($error): ?><p class="alert error"><?= h($error) ?></p><?php endif ?>
  <?php if ($msg): ?><p class="alert ok"><?= h($msg) ?></p><?php endif ?>

  <section class="card form"><div class="card-body">
    <h2>Sauvegarde</h2>
    <p class="small"><?= setting('backup_day') ? 'Dernière copie automatique de la base : ' . h(date_fr((string) setting('backup_day'), true, true)) . '.' : 'Pas encore de copie automatique : elle est faite chaque matin par la tâche de 7 h 30.' ?></p>
    <p class="muted small">Cette copie reste sur le serveur. Une fois par mois, téléchargez aussi l’archive complète (instants, images, audios) et gardez-la sur votre ordinateur, dans un endroit privé.</p>
    <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="backup"><button class="btn">Télécharger une sauvegarde</button></form>
  </div></section>

  <section class="card form section-gap"><div class="card-body">
    <h2>Double authentification</h2>
    <?php if ($codes): ?>
      <p class="alert ok">C’est activé ✔ Un code vous sera demandé à chaque connexion.</p>
      <p><strong>Notez ces codes de secours maintenant</strong> : ils ne seront plus affichés. Chacun permet une seule connexion si vous perdez votre téléphone.</p>
      <ul class="codes"><?php foreach ($codes as $code): ?><li><code><?= h($code) ?></code></li><?php endforeach ?></ul>
    <?php elseif (twofa_enabled()): ?>
      <p>Activée ✔ Un code du téléphone est demandé à chaque connexion.</p>
      <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="disable">
        <label>Mot de passe, pour la désactiver <input type="password" name="password" autocomplete="current-password" required></label>
        <button class="btn btn-danger">Désactiver</button></form>
    <?php elseif ($new !== ''): ?>
      <ol>
        <li>Installez une application de codes sur le téléphone (Google Authenticator, Microsoft Authenticator…).</li>
        <li>Depuis ce téléphone, <a href="otpauth://totp/Sophro%20du%20jour:admin?secret=<?= h($new) ?>&amp;issuer=Sophro%20du%20jour">ajoutez le compte en touchant ce lien</a>. Sinon, saisissez cette clé dans l’application : <code class="totp-key"><?= h(trim(chunk_split($new, 4, ' '))) ?></code></li>
        <li>Recopiez le code à 6 chiffres affiché.</li>
      </ol>
      <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="confirm">
        <label>Code à 6 chiffres <input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
        <button class="btn">Activer</button></form>
      <form method="post" class="section-gap"><?= csrf_field() ?><input type="hidden" name="action" value="cancel"><button class="linkish">Annuler</button></form>
    <?php else: ?>
      <p class="muted small">Facultatif. En plus du mot de passe, un code affiché par votre téléphone est demandé : même avec le mot de passe, personne d’autre ne peut entrer.</p>
      <form method="post"><?= csrf_field() ?><input type="hidden" name="action" value="start"><button class="btn btn-ghost">Activer la double authentification</button></form>
    <?php endif ?>
  </div></section>

  <h2>Journal</h2>
  <p class="muted small">Connexions et modifications des 6 derniers mois (100 dernières lignes).</p>
  <ul class="upcoming">
    <?php foreach (admin_log_rows() as $l): ?>
      <li class="small"><span class="up-day"><?= h(date('d/m/Y H:i', strtotime($l['at']))) ?></span><span><?= h($l['event']) ?><?= $l['detail'] !== '' ? ' : ' . h($l['detail']) : '' ?></span></li>
    <?php endforeach ?>
  </ul>
</main>
<?php page_foot();
