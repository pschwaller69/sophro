<?php
declare(strict_types=1);

require_once __DIR__ . '/security.php';

function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('sophro_admin');
    session_set_cookie_params([
        'lifetime' => 60 * 60 * 24 * 30,
        'path'     => '/',
        'secure'   => str_starts_with(base_url(), 'https'),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    ini_set('session.gc_maxlifetime', (string) (60 * 60 * 24 * 30));
    session_start();
}

function is_admin(): bool
{
    start_session();
    return !empty($_SESSION['admin']) && hash_equals(session_mark(), (string) ($_SESSION['mark'] ?? ''));
}

/** Change avec le mot de passe ou la double authentification : les autres appareils connectés sont alors déconnectés. */
function session_mark(): string
{
    return hash('sha256', admin_hash() . '|' . setting('totp_secret'));
}

function admin_hash(): string
{
    return (string) (cfg('admin_password_hash') ?: setting('admin_password_hash'));
}

function password_is_set(): bool
{
    return admin_hash() !== '';
}

/** Enregistre un nouveau mot de passe. Retourne un message d'erreur, ou null si tout va bien. */
function set_password(string $pw, string $confirm): ?string
{
    if (mb_strlen($pw) < 8) {
        return 'Le mot de passe doit contenir au moins 8 caractères.';
    }
    if ($pw !== $confirm) {
        return 'Les deux mots de passe ne sont pas identiques.';
    }
    set_setting('admin_password_hash', password_hash($pw, PASSWORD_DEFAULT));
    return null;
}

function login_session(): void
{
    start_session();
    session_regenerate_id(true);
    unset($_SESSION['pending_2fa']);
    $_SESSION['admin'] = true;
    $_SESSION['mark'] = session_mark();
}

/** Essai compté ; false si l'adresse en a déjà fait trop (une seule ligne de journal par blocage). */
function login_allowed(): bool
{
    if (rate_ok('login', LOGIN_MAX_FAILURES, LOGIN_WINDOW)) {
        return true;
    }
    $st = db()->prepare("SELECT 1 FROM admin_log WHERE event = 'Connexion bloquée' AND at >= ?");
    $st->execute([date('Y-m-d H:i:s', time() - LOGIN_WINDOW)]);
    if (!$st->fetchColumn()) {
        admin_log('Connexion bloquée', 'trop d’essais');
    }
    return false;
}

/** Première étape. Retourne ok | code (double authentification à finir) | bad | blocked. */
function try_login(string $password): string
{
    if (!login_allowed()) {
        return 'blocked';
    }
    $hash = admin_hash();
    if ($hash === '' || !password_verify($password, $hash)) {
        admin_log('Connexion refusée', 'mot de passe');
        usleep(800000); // ralentit les essais au hasard
        return 'bad';
    }
    if (twofa_enabled()) {
        start_session();
        session_regenerate_id(true);
        $_SESSION['pending_2fa'] = ['at' => time(), 'mark' => session_mark()];
        return 'code';
    }
    rate_reset('login');
    login_session();
    admin_log('Connexion');
    return 'ok';
}

/** Le mot de passe vient d'être accepté et le code est attendu (5 minutes au plus). */
function code_pending(): bool
{
    start_session();
    $p = $_SESSION['pending_2fa'] ?? null;
    return $p && twofa_enabled() && $p['at'] > time() - 300 && hash_equals(session_mark(), $p['mark']);
}

/** Deuxième étape. Retourne ok | bad | blocked. */
function try_code(string $code): string
{
    if (!login_allowed()) {
        return 'blocked';
    }
    if (!twofa_check($code)) {
        admin_log('Connexion refusée', 'code');
        usleep(800000);
        return 'bad';
    }
    rate_reset('login');
    login_session();
    admin_log('Connexion', 'avec code');
    return 'ok';
}

function logout(): void
{
    start_session();
    $_SESSION = [];
    setcookie(session_name(), '', ['expires' => 1, 'path' => '/', 'secure' => str_starts_with(base_url(), 'https'), 'httponly' => true, 'samesite' => 'Lax']);
    session_destroy();
}

function csrf_token(): string
{
    start_session();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['csrf'];
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . h(csrf_token()) . '">';
}

function check_csrf(): void
{
    if (!hash_equals(csrf_token(), (string) ($_POST['csrf'] ?? ''))) {
        http_response_code(400);
        exit('Session expirée, rechargez la page.');
    }
}

function require_admin(): void
{
    if (!is_admin()) {
        header('Location: /admin/');
        exit;
    }
}
