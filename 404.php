<?php
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require ROOT . '/lib/layout.php';

http_response_code(404);
page_head(['title' => 'Page introuvable', 'noindex' => true], 'public');
?>
<header class="site-header">
  <a href="/" class="brand"><img src="/assets/icon.svg" alt="" width="36" height="36"><span><?= h(cfg('site_name')) ?></span></a>
</header>
<main class="wrap">
  <article class="card text-only"><div class="card-body">
    <h1 class="card-title">Cette page n’existe pas</h1>
    <p>Le lien est peut-être incomplet, ou l’instant a été retiré.</p>
    <div class="actions"><a class="btn" href="/">Voir l’instant du jour</a></div>
  </div></article>
</main>
<?php page_foot();
