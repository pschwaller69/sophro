<?php
declare(strict_types=1);

/*
 * Sauvegardes : une copie de la base chaque matin (tâche cron), hors du dossier web,
 * et une archive complète (base + images + audios) à télécharger depuis l'admin.
 */

const BACKUP_KEEP = 14;

/** Dossier des copies du matin : à côté du dossier du site, donc jamais accessible depuis le web. */
function backup_dir(): string
{
    return (string) (cfg('backup_dir') ?: dirname(ROOT) . '/sophro-sauvegardes');
}

/** Copie cohérente de la base, même si quelqu'un l'utilise en même temps. */
function copy_database(string $to): void
{
    @unlink($to);
    db()->exec('VACUUM INTO ' . db()->quote($to));
    @chmod($to, 0600);
}

/** Copie du jour + suppression des plus anciennes. Retourne le nom du fichier. */
function daily_backup(): string
{
    $dir = backup_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0700, true)) {
        throw new RuntimeException("dossier impossible à créer ($dir)");
    }
    $file = $dir . '/sophro-' . date('Y-m-d') . '.sqlite';
    copy_database($file . '.tmp');
    rename($file . '.tmp', $file);
    $all = glob($dir . '/sophro-????-??-??.sqlite') ?: [];
    sort($all);
    foreach (array_slice($all, 0, -BACKUP_KEEP) as $old) {
        @unlink($old);
    }
    set_setting('backup_day', date('Y-m-d'));
    return basename($file);
}

/** Archive complète à garder hors du serveur. Les secrets faciles à ressaisir n'y sont pas. Retourne son chemin. */
function full_backup(): string
{
    if (!class_exists('ZipArchive')) {
        throw new RuntimeException("L'extension Zip de PHP n'est pas activée sur le serveur.");
    }
    $tmp = (string) tempnam(sys_get_temp_dir(), 'sophro');
    $dbCopy = $tmp . '.sqlite';
    copy_database($dbCopy);
    $copy = new PDO('sqlite:' . $dbCopy);
    $copy->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $copy->exec("DELETE FROM settings WHERE key IN ('fb_token', 'totp_secret', 'totp_recovery', 'totp_last')");
    $copy->exec('VACUUM');
    $copy = null;

    $zip = new ZipArchive();
    if ($zip->open($tmp, ZipArchive::OVERWRITE) !== true) {
        @unlink($dbCopy);
        throw new RuntimeException("L'archive n'a pas pu être créée.");
    }
    $zip->addFile($dbCopy, 'data/sophro.sqlite');
    foreach (glob(ROOT . '/uploads/*') ?: [] as $f) {
        if (is_file($f)) {
            $zip->addFile($f, 'uploads/' . basename($f));
            $zip->setCompressionName('uploads/' . basename($f), ZipArchive::CM_STORE); // déjà compressés
        }
    }
    $ok = $zip->close();
    @unlink($dbCopy);
    if (!$ok) {
        @unlink($tmp);
        throw new RuntimeException("L'archive n'a pas pu être créée (place insuffisante ?).");
    }
    return $tmp;
}
