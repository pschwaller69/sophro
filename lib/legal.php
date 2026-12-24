<?php
declare(strict_types=1);

/* Informations affichées sur la page « Mentions légales et confidentialité », saisies dans l'admin. */

// clé => [libellé, aide, obligatoire]
const LEGAL_FIELDS = [
    'legal_name'    => ['Éditrice', 'Prénom et nom, ex. « Marie Dupont, sophrologue, EI »', true],
    'legal_address' => ['Adresse', 'Adresse professionnelle (ou de domiciliation)', true],
    'legal_email'   => ['E-mail', 'Adresse à laquelle on peut écrire', true],
    'legal_phone'   => ['Téléphone', 'Numéro professionnel', true],
    'legal_siret'   => ['SIRET', 'Numéro d’immatriculation, s’il existe', false],
    'legal_other'   => ['Autres informations', 'Ex. directrice de la publication, numéro de TVA, médiateur de la consommation', false],
    'legal_host'    => ['Hébergeur', 'Nom, adresse et téléphone de l’hébergeur', true],
];
const LEGAL_HOST_DEFAULT = 'o2switch, Chemin des Pardiaux, 63000 Clermont-Ferrand, 04 44 44 60 40';

function legal_values(): array
{
    $out = [];
    foreach (array_keys(LEGAL_FIELDS) as $k) {
        $out[$k] = trim((string) setting($k));
    }
    $out['legal_host'] = $out['legal_host'] ?: LEGAL_HOST_DEFAULT;
    return $out;
}

/** Libellés des informations obligatoires pas encore remplies. */
function legal_missing(): array
{
    $v = legal_values();
    return array_values(array_map(fn($f) => $f[0], array_filter(LEGAL_FIELDS, fn($f, $k) => $f[2] && $v[$k] === '', ARRAY_FILTER_USE_BOTH)));
}
