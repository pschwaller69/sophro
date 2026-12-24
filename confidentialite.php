<?php
declare(strict_types=1);

require __DIR__ . '/lib/bootstrap.php';
require ROOT . '/lib/layout.php';
require ROOT . '/lib/legal.php';

$l = legal_values();
$mail = $l['legal_email'];
page_head(['title' => 'Mentions légales et confidentialité', 'url' => base_url() . '/confidentialite.php'], 'public');
?>
<header class="site-header">
  <a href="/" class="brand"><img src="/assets/icon.svg" alt="" width="36" height="36"><span><?= h(cfg('site_name')) ?></span></a>
</header>
<main class="wrap">
  <article class="card legal"><div class="card-body">
    <h1 class="card-title">Mentions légales et confidentialité</h1>

    <h2>Qui publie ce site ?</h2>
    <?php if (legal_missing()): ?><p>Ces informations sont en cours de rédaction.</p><?php endif ?>
    <ul>
      <?php foreach (LEGAL_FIELDS as $k => [$label]): if ($k !== 'legal_host' && $l[$k] !== ''): ?>
        <li><?= h($label) ?> : <?= $k === 'legal_email' ? '<a href="mailto:' . h($mail) . '">' . h($mail) . '</a>' : nl2br(h($l[$k])) ?></li>
      <?php endif; endforeach ?>
    </ul>
    <p>Hébergement : <?= nl2br(h($l['legal_host'])) ?></p>

    <h2>Un accompagnement, pas un soin médical</h2>
    <p>Les instants proposés ici sont des exercices de détente. Ils ne remplacent ni un avis, ni un traitement médical.</p>

    <h2>Quelles données, et pourquoi ?</h2>
    <p>Le site s’utilise sans compte : il ne demande ni nom, ni adresse e-mail.</p>
    <ul>
      <li><strong>Compter les visites.</strong> Un numéro tiré au hasard est gardé sur votre appareil pendant 13 mois au plus. Il est transformé (haché) avant d’être enregistré, avec le jour, l’instant ouvert et la façon d’y arriver (site, appli, notification, lien partagé). Il sert seulement à savoir combien de personnes ont vu un instant. Ces lignes sont effacées au bout de 13 mois. Base légale : intérêt légitime à mesurer l’audience du site.</li>
      <li><strong>Envoyer la notification du matin</strong>, si vous l’avez demandée. Le site garde l’adresse technique fournie par votre navigateur (Google, Apple, Mozilla ou Microsoft, qui acheminent la notification). Elle est effacée quand vous touchez « Ne plus recevoir », ou quand le navigateur signale qu’elle n’est plus valable. Base légale : votre consentement.</li>
      <li><strong>Protéger le site.</strong> Votre adresse IP, transformée elle aussi, sert à limiter les envois répétés ; elle est normalement effacée après un jour. L’hébergeur tient par ailleurs ses propres journaux techniques.</li>
    </ul>
    <p>Aucune publicité, aucun traceur d’un autre site, aucune revente. Les copies de sauvegarde quotidiennes sont remplacées au bout de deux semaines environ. Quand vous partagez un instant sur un réseau social, ce sont les règles de ce réseau qui s’appliquent.</p>

    <h2>Ne pas être compté</h2>
    <p id="optout-state">Vos visites sont comptées, sans savoir qui vous êtes.</p>
    <p><button type="button" class="btn btn-ghost" id="optout" hidden>Ne plus compter mes visites</button></p>

    <h2>Vos droits</h2>
    <p>Vous pouvez demander à consulter, corriger ou effacer les données qui vous concernent, ou vous opposer à leur utilisation<?php if ($mail !== ''): ?>, en écrivant à <a href="mailto:<?= h($mail) ?>"><?= h($mail) ?></a><?php endif ?>. Comme le site ne connaît pas votre identité, il faudra parfois un détail technique pour retrouver vos données. Vous pouvez aussi vous adresser à la <a href="https://www.cnil.fr/fr/plaintes" rel="noopener">CNIL</a>.</p>
    <div class="actions"><a class="btn" href="/">Voir l’instant du jour</a></div>
  </div></article>
</main>
<?php page_foot();
