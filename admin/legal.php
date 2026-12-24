<?php
declare(strict_types=1);

require dirname(__DIR__) . '/lib/bootstrap.php';
require ROOT . '/lib/auth.php';
require ROOT . '/lib/layout.php';
require ROOT . '/lib/legal.php';

require_admin();

$error = null;
$saved = false;
$v = legal_values();
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    check_csrf();
    foreach (array_keys(LEGAL_FIELDS) as $k) {
        $v[$k] = mb_substr(trim((string) ($_POST[$k] ?? '')), 0, 500);
    }
    if ($v['legal_email'] !== '' && !filter_var($v['legal_email'], FILTER_VALIDATE_EMAIL)) {
        $error = 'L’adresse e-mail n’est pas valide.';
    } else {
        foreach ($v as $k => $value) {
            set_setting($k, $value);
        }
        admin_log('Mentions légales modifiées');
        $v = legal_values();
        $saved = true;
    }
}

page_head(['title' => 'Mentions légales', 'noindex' => true], 'admin');
?>
<header class="site-header">
  <a href="/admin/" class="brand"><img src="/assets/icon.svg" alt="" width="36" height="36"><span>Administration</span></a>
  <nav><a href="/admin/">← Retour</a></nav>
</header>
<main class="wrap">
  <h1 class="admin-title">Mentions légales</h1>
  <?php if ($saved): ?><p class="alert ok">Enregistré ✔</p><?php endif ?>
  <?php if ($error): ?><p class="alert error"><?= h($error) ?></p><?php endif ?>
  <p class="muted small">Ces informations sont affichées à tout le monde sur la page
    <a href="/confidentialite.php" target="_blank" rel="noopener">Mentions légales et confidentialité</a>. Le texte de cette page est un modèle : faites-le relire avant de vous y fier.</p>
  <form method="post" class="form card"><div class="card-body">
    <?= csrf_field() ?>
    <?php foreach (LEGAL_FIELDS as $k => [$label, $help, $required]): ?>
      <label><?= h($label) ?> <span class="muted">(<?= $required ? 'à remplir' : 'facultatif' ?>)</span>
        <?php if (in_array($k, ['legal_address', 'legal_other', 'legal_host'], true)): ?>
          <textarea name="<?= $k ?>" rows="2" maxlength="500"><?= h($v[$k]) ?></textarea>
        <?php else: ?>
          <input type="<?= $k === 'legal_email' ? 'email' : 'text' ?>" name="<?= $k ?>" value="<?= h($v[$k]) ?>" maxlength="200">
        <?php endif ?>
        <small class="muted"><?= h($help) ?></small>
      </label>
    <?php endforeach ?>
    <div class="actions"><button class="btn">Enregistrer</button></div>
  </div></form>
</main>
<?php page_foot();
