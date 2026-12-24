<?php
declare(strict_types=1);

/*
 * Images et audios des brouillons et des instants à venir : leur lien direct n'est ouvert qu'à l'admin.
 * Un repère vide data/prive/<fichier> dit à .htaccess de passer par media.php, qui vérifie dans la base.
 * Les fichiers publiés, eux, restent servis directement par Apache.
 */

function media_is_public(string $file): bool
{
    $st = db()->prepare('SELECT * FROM contents WHERE image = ? OR audio = ?');
    $st->execute([$file, $file]);
    foreach ($st->fetchAll() as $c) {
        if (is_public($c)) {
            return true;
        }
    }
    return false;
}

/** Met les repères à jour (après chaque changement, et chaque matin). */
function sync_private_media(): void
{
    $dir = ROOT . '/data/prive';
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
    $private = $public = [];
    foreach (db()->query('SELECT * FROM contents WHERE image IS NOT NULL OR audio IS NOT NULL')->fetchAll() as $c) {
        foreach (array_filter([$c['image'], $c['audio']]) as $f) {
            is_public($c) ? $public[$f] = true : $private[$f] = true;
        }
    }
    $private = array_diff_key($private, $public);
    foreach (glob($dir . '/*') ?: [] as $m) {
        if (!isset($private[basename($m)])) {
            @unlink($m);
        }
    }
    foreach (array_keys($private) as $f) {
        touch($dir . '/' . basename((string) $f));
    }
}

/** Supprime les aperçus de partage générés pour un instant. */
function delete_previews(int $id): void
{
    foreach (glob(ROOT . '/uploads/og/' . $id . '-*') ?: [] as $f) {
        @unlink($f);
    }
}
