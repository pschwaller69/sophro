<?php
declare(strict_types=1);

/*
 * Protection de l'administration : essais de connexion limités, journal, double authentification (TOTP).
 */

const LOGIN_MAX_FAILURES = 8;          // essais ratés autorisés…
const LOGIN_WINDOW = 15 * 60;          // … sur 15 minutes, par adresse
const LOG_KEEP = '-6 months';

/** Adresse du visiteur, hachée avec un sel : sert à compter les essais, jamais à identifier quelqu'un. */
function client_key(): string
{
    $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
    $bin = @inet_pton($ip);
    if ($bin !== false && strlen($bin) === 16) {
        $ip = bin2hex(substr($bin, 0, 8));     // IPv6 : un abonné dispose de tout un bloc /64
    }
    $salt = setting('rate_salt');
    if (!$salt) {
        db()->prepare("INSERT OR IGNORE INTO settings(key, value) VALUES('rate_salt', ?)")->execute([bin2hex(random_bytes(16))]);
        $salt = (string) setting('rate_salt');
    }
    return substr(hash('sha256', $salt . $ip), 0, 24);
}

/** Compte une action et dit si elle reste sous la limite ($max par période de $seconds, par adresse). */
function rate_ok(string $action, int $max, int $seconds): bool
{
    $now = time();
    $key = client_key();
    if (random_int(1, 50) === 1) {
        db()->prepare('DELETE FROM rate_limits WHERE at < ?')->execute([$now - 86400]);
    }
    // Compté avant d'être vérifié : des essais envoyés en même temps ne passent pas entre les mailles.
    db()->prepare('INSERT INTO rate_limits(action, client, at) VALUES(?, ?, ?)')->execute([$action, $key, $now]);
    $st = db()->prepare('SELECT COUNT(*) FROM rate_limits WHERE action = ? AND client = ? AND at > ?');
    $st->execute([$action, $key, $now - $seconds]);
    return (int) $st->fetchColumn() <= $max;
}

function rate_reset(string $action): void
{
    db()->prepare('DELETE FROM rate_limits WHERE action = ? AND client = ?')->execute([$action, client_key()]);
}

/** Journal de l'administration. Ne jamais y écrire de mot de passe, de code ou de jeton. */
function admin_log(string $event, string $detail = ''): void
{
    db()->prepare('INSERT INTO admin_log(at, event, detail) VALUES(?, ?, ?)')
        ->execute([date('Y-m-d H:i:s'), $event, mb_substr($detail, 0, 200)]);
    if (random_int(1, 50) === 1) {
        db()->prepare('DELETE FROM admin_log WHERE at < ?')->execute([date('Y-m-d H:i:s', strtotime(LOG_KEEP))]);
    }
}

function admin_log_rows(int $limit = 100): array
{
    $st = db()->prepare('SELECT * FROM admin_log WHERE at >= ? ORDER BY id DESC LIMIT ' . $limit);
    $st->execute([date('Y-m-d H:i:s', strtotime(LOG_KEEP))]);
    return $st->fetchAll();
}

/** Connexions ratées des 7 derniers jours (alerte sur l'accueil de l'admin). */
function recent_failures(): int
{
    $st = db()->prepare("SELECT COUNT(*) FROM admin_log WHERE event IN ('Connexion refusée', 'Connexion bloquée') AND at >= ?");
    $st->execute([date('Y-m-d H:i:s', strtotime('-7 days'))]);
    return (int) $st->fetchColumn();
}

// --- Double authentification (codes à 6 chiffres, RFC 6238) ---

function base32_encode(string $bin): string
{
    $bits = '';
    foreach (str_split($bin) as $ch) {
        $bits .= str_pad(decbin(ord($ch)), 8, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 5) as $chunk) {
        $out .= 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[bindec(str_pad($chunk, 5, '0'))];
    }
    return $out;
}

function base32_decode_str(string $s): string
{
    $bits = '';
    foreach (str_split($s) as $ch) {
        $bits .= str_pad(decbin((int) strpos('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', $ch)), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 8) as $byte) {
        if (strlen($byte) === 8) {
            $out .= chr((int) bindec($byte));
        }
    }
    return $out;
}

function totp_code(string $secret, int $step): string
{
    $hash = hash_hmac('sha1', pack('J', $step), base32_decode_str($secret), true);
    $o = ord($hash[19]) & 0x0f;
    $n = unpack('N', substr($hash, $o, 4))[1] & 0x7fffffff;
    return str_pad((string) ($n % 1000000), 6, '0', STR_PAD_LEFT);
}

/** Vérifie un code (30 s de décalage tolérées). Retourne la période utilisée, ou null. */
function totp_match(string $secret, string $code): ?int
{
    $code = (string) preg_replace('/\D/', '', $code);
    $now = intdiv(time(), 30);
    foreach ([0, -1, 1] as $d) {
        if (hash_equals(totp_code($secret, $now + $d), $code)) {
            return $now + $d;
        }
    }
    return null;
}

function twofa_enabled(): bool
{
    return (string) setting('totp_secret') !== '';
}

/** Code de l'application ou code de secours ; chacun ne sert qu'une fois. */
function twofa_check(string $input): bool
{
    $step = totp_match((string) setting('totp_secret'), $input);
    if ($step !== null) {
        if ($step <= (int) setting('totp_last')) {
            return false;
        }
        set_setting('totp_last', (string) $step);
        return true;
    }
    $hash = hash('sha256', strtolower((string) preg_replace('/[^a-z0-9]/i', '', $input)));
    $codes = json_decode((string) setting('totp_recovery'), true) ?: [];
    if (!in_array($hash, $codes, true)) {
        return false;
    }
    set_setting('totp_recovery', (string) json_encode(array_values(array_diff($codes, [$hash]))));
    admin_log('Code de secours utilisé');
    return true;
}

/** Active la double authentification et retourne les codes de secours (affichés une seule fois). */
function twofa_enable(string $secret, int $step): array
{
    $codes = [];
    for ($i = 0; $i < 8; $i++) {
        $codes[] = bin2hex(random_bytes(3)) . '-' . bin2hex(random_bytes(3));
    }
    set_setting('totp_recovery', (string) json_encode(array_map(fn($c) => hash('sha256', str_replace('-', '', $c)), $codes)));
    set_setting('totp_last', (string) $step);
    set_setting('totp_secret', $secret);
    return $codes;
}

function twofa_disable(): void
{
    foreach (['totp_secret', 'totp_recovery', 'totp_last'] as $k) {
        set_setting($k, '');
    }
}
