<?php
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/daily.php';
require __DIR__ . '/lib/layout.php';
require __DIR__ . '/lib/push.php';

$today = date('Y-m-d');
$c = null;
$isPermalink = false;

if (isset($_GET['p'])) {
    $c = get_content((int) $_GET['p']);
    if ($c && is_public($c, $today)) {
        $isPermalink = true;
    } else {
        http_response_code(404);
        $c = null;
    }
}
if (!$isPermalink) {
    $c = content_for_day($today);
}
$recent = recent_days($today, 7);
$offert = !$isPermalink && isset($_GET['offert']);   // lien envoyé avec « Offrir à un proche »

$meta = [];
if ($c) {
    $meta = [
        'title'       => content_label($c),
        'description' => excerpt((string) $c['body'], 200) ?: (string) cfg('site_tagline'),
        'url'         => content_url($c),
        'image'       => og_image_url($c),
        'audio'       => $c['audio'] ? base_url() . media_url($c['audio']) : null,
    ];
    if (!$isPermalink) {
        $meta['title'] = (string) cfg('site_name');
        $meta['url'] = base_url() . '/';
    }
    if ($offert) {
        $meta['title'] = 'Un instant de sophrologie, offert par un proche';
        $meta['description'] = 'Chaque matin, une phrase, une image ou une mini-séance audio pour souffler un moment. Gratuit, sans inscription.';
        $meta['image'] = base_url() . '/assets/og-default.png';
    }
}

try {
    $meta['vapid'] = vapid_public_key();
} catch (Throwable $e) {
    // pas de notifications si OpenSSL ne le permet pas
}
page_head($meta, 'public');
?>
<header class="site-header">
  <a href="/" class="brand"><img src="/assets/icon.svg" alt="" width="36" height="36"><span><?= h(cfg('site_name')) ?></span></a>
  <button type="button" class="btn btn-ghost" id="install-btn" hidden>Installer l'app</button>
</header>

<main class="wrap"<?php if ($c): ?> data-view="<?= (int) $c['id'] ?>" data-view-kind="<?= $isPermalink ? 'link' : 'today' ?>"<?php endif ?>>
  <p class="today-label">
    <?= $isPermalink ? 'Un instant partagé avec vous' : ($offert ? 'Un proche vous offre ce moment · ' : 'L’instant du jour · ') . h(date_fr($today)) ?>
  </p>

  <?php if ($c): ?>
    <?= render_content($c) ?>
    <div class="actions">
      <?= share_button($c) ?>
      <?php if ($isPermalink): ?><a class="btn btn-ghost" href="/">Voir l’instant du jour</a><?php endif ?>
    </div>
  <?php endif ?>

  <section class="daily-cta" id="daily-cta" hidden>
    <p class="daily-cta-title">Recevoir l’instant chaque jour</p>
    <p class="daily-cta-text">Une phrase, une image ou une mini-séance de sophrologie, chaque matin à <?= h(cfg('notify_label')) ?> sur votre téléphone. Gratuit, sans inscription.</p>
    <button type="button" class="btn btn-cta" id="daily-cta-btn">🌿 Recevoir l’instant chaque jour</button>
  </section>

  <?php if (!$c): ?>
    <article class="card text-only"><div class="card-body">
      <div class="card-text">Prenez le temps de respirer profondément… Le premier instant arrive très bientôt.</div>
    </div></article>
  <?php endif ?>

  <div class="notify" id="notify" hidden>
    <button type="button" class="btn btn-ghost" id="notify-on">🔔 Me prévenir chaque jour à <?= h(cfg('notify_label')) ?></button>
    <p class="muted small" id="notify-state" hidden>🔔 Vous recevez la notification chaque jour à <?= h(cfg('notify_label')) ?>. <button type="button" class="linkish" id="notify-off">Ne plus recevoir</button></p>
    <p class="muted small" id="notify-ios" hidden>Pour recevoir une notification chaque matin sur iPhone, ajoutez d'abord l'application à l'écran d'accueil, puis ouvrez-la depuis son icône.</p>
    <p class="muted small" id="notify-denied" hidden>Les notifications sont bloquées pour ce site dans les réglages du téléphone.</p>
  </div>

  <?php if ($recent): ?>
    <section class="recent">
      <h2>Les jours précédents</h2>
      <ul>
        <?php foreach ($recent as $r): ?>
          <li><a href="/p/<?= (int) $r['id'] ?>">
            <span class="recent-day"><?= h(date_fr($r['day'])) ?></span>
            <span class="recent-title"><?= h(content_label($r)) ?></span>
            <span class="recent-kind kind-<?= content_kind($r) ?>"><?= content_kind($r) ?></span>
          </a></li>
        <?php endforeach ?>
      </ul>
    </section>
  <?php endif ?>


  <section class="gift">
    <p class="gift-text">Ces instants vous font du bien ? Offrez-les à quelqu’un qui compte pour vous.</p>
    <button type="button" class="btn btn-ghost" id="gift-btn"
      data-url="<?= h(base_url()) ?>/?offert=1"
      data-title="<?= h(cfg('site_name')) ?>"
      data-text="J’ai pensé à toi 🌿 Chaque matin, « <?= h(cfg('site_name')) ?> » propose un petit instant de sophrologie : une phrase, une image ou une courte séance audio pour souffler un moment. C’est gratuit, sans inscription, et ça s’installe sur le téléphone en quelques secondes. Je te l’offre :">🎁 Offrir à un proche</button>
    <p class="small"><button type="button" class="linkish" id="share-app">ou montrer le QR code</button></p>
  </section>

  <dialog id="qr-dialog" class="share-dialog qr-dialog">
    <form method="dialog"><button class="close" aria-label="Fermer">×</button></form>
    <h2>Offrir l’application</h2>
    <p class="muted small">Faites scanner ce code avec l’appareil photo d’un téléphone :</p>
    <img src="/assets/qr-sophro.svg" alt="QR code vers <?= h(parse_url(base_url(), PHP_URL_HOST)) ?>" width="240" height="240">
    <p class="qr-url"><?= h(parse_url(base_url(), PHP_URL_HOST)) ?></p>
    <div class="share-links">
      <button type="button" data-gift>Envoyer le lien</button>
      <a href="/assets/qr-sophro.png" download="qr-sophro-du-jour.png" class="qr-download">Télécharger le QR code</a>
    </div>
  </dialog>

  <dialog id="install-guide" class="share-dialog guide-dialog" aria-labelledby="guide-title">
    <form method="dialog"><button class="close" aria-label="Fermer">×</button></form>
    <h2 id="guide-title">Recevoir l’instant chaque jour</h2>

    <div data-guide="inapp" id="inapp-hint" hidden>
      <p>Vous êtes dans le navigateur de <span data-inapp-app>Facebook</span>, qui ne permet pas d’installer l’application.
        Première étape : ouvrir cette page dans <strong data-inapp-browser>votre navigateur</strong>.</p>
      <div class="inapp-actions">
        <a class="btn" id="inapp-open" href="/" hidden>Ouvrir dans Chrome</a>
        <button type="button" class="btn btn-ghost" id="inapp-copy">Copier le lien</button>
      </div>
      <p class="muted small" id="inapp-copied" hidden>Lien copié : collez-le dans <span data-inapp-browser>votre navigateur</span>.</p>
      <p class="guide-or">Si le bouton ne fait rien :</p>
      <ol class="guide-steps" data-inapp-os="android" hidden>
        <li>touchez les trois points <strong>⋮</strong> en haut à droite,</li>
        <li>puis <strong>Ouvrir dans Chrome</strong> (ou « dans le navigateur »).</li>
      </ol>
      <ol class="guide-steps" data-inapp-os="ios" hidden>
        <li>touchez les trois points <strong>⋯</strong> (en haut ou en bas à droite),</li>
        <li>puis <strong>Ouvrir dans le navigateur externe</strong> (ou « dans Safari »).</li>
      </ol>
      <p class="small">La page s’ouvrira dans <span data-inapp-browser>votre navigateur</span> avec la suite des étapes.</p>
    </div>

    <div data-guide="android" hidden>
      <ol class="guide-steps big">
        <li><strong>Installez l’application</strong> sur votre téléphone.
          <button type="button" class="btn" id="guide-install" hidden>Installer l’application</button>
          <span id="guide-install-manual">Touchez les trois points <strong>⋮</strong> en haut à droite, puis <strong>Installer l’application</strong> (ou « Ajouter à l’écran d’accueil »).</span>
          <span class="guide-done" id="guide-installed" hidden>✔ Installée : elle est sur votre écran d’accueil.</span>
        </li>
        <li><strong>Activez le rappel du matin.</strong>
          <button type="button" class="btn btn-ghost" data-notify-on>🔔 Me prévenir chaque jour à <?= h(cfg('notify_label')) ?></button>
          <span class="guide-done" data-notify-done hidden>✔ C’est activé : à demain <?= h(cfg('notify_label')) ?> !</span>
          <span class="muted small" data-notify-blocked hidden>Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du téléphone.</span>
        </li>
      </ol>
    </div>

    <div data-guide="ios" hidden>
      <ol class="guide-steps big">
        <li>Touchez <strong>Partager</strong> <svg class="ios-share" aria-label="(carré avec une flèche vers le haut)" viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M8 7l4-4 4 4M7 11H5v10h14V11h-2"/></svg>
          en bas de l’écran <span class="muted">(sur les iPhone récents, dans le menu <strong>⋯</strong> en bas à droite)</span>.</li>
        <li>Faites défiler et touchez <strong>Sur l’écran d’accueil</strong>, puis <strong>Ajouter</strong>.</li>
        <li>Ouvrez « <?= h(cfg('site_name')) ?> » depuis sa nouvelle icône et touchez <strong>🔔 Me prévenir chaque jour à <?= h(cfg('notify_label')) ?></strong>.</li>
      </ol>
      <p class="muted small">Sur iPhone, l’installation se fait depuis Safari.</p>
    </div>

    <div data-guide="desktop" hidden>
      <p>L’application s’installe sur un téléphone. Scannez ce code avec son appareil photo :</p>
      <img class="guide-qr" src="/assets/qr-sophro.svg" alt="QR code vers <?= h(parse_url(base_url(), PHP_URL_HOST)) ?>" width="200" height="200">
      <p class="small">Puis touchez « Recevoir l’instant chaque jour » sur la page qui s’ouvre.</p>
    </div>

    <p class="muted small guide-foot">Une seule notification par jour, à <?= h(cfg('notify_label')) ?>. Gratuit, sans inscription, et vous pouvez l’arrêter à tout moment.</p>
  </dialog>
</main>
<?php page_foot();
