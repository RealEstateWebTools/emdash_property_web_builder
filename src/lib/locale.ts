/**
 * Locale validation and path helpers.
 *
 * Must stay in sync with the i18n block in astro.config.ts.
 * When adding a new locale:
 *   1. Add it to i18n.locales in astro.config.ts
 *   2. Add it to SUPPORTED_LOCALES here
 *   3. Do NOT add i18n.fallback: it redirects localized 404s (see astro.config.ts)
 */

export const DEFAULT_LOCALE = 'en'

/** Non-default locales only — these appear as URL prefixes (/es/, /fr/). */
export const SUPPORTED_LOCALES = ['es', 'fr'] as const
export type SupportedLocale = typeof SUPPORTED_LOCALES[number]

export const ALL_LOCALES = [DEFAULT_LOCALE, ...SUPPORTED_LOCALES] as const
export type Locale = typeof ALL_LOCALES[number]

const LOCALE_LABELS: Record<string, string> = { en: 'EN', es: 'ES', fr: 'FR' }
export function localeLabel(locale: string): string {
  return LOCALE_LABELS[locale] ?? locale.toUpperCase()
}

/**
 * Returns the locale if it is a valid non-default locale, null otherwise.
 * Used in [lang] pages to guard against arbitrary URL segments matching the route.
 */
export function validateLocale(lang: string | undefined): SupportedLocale | null {
  if (!lang) return null
  return (SUPPORTED_LOCALES as readonly string[]).includes(lang)
    ? (lang as SupportedLocale)
    : null
}

/**
 * Build a locale-prefixed path.
 * Default locale gets no prefix; non-default locales are prefixed with /<locale>.
 *
 * localePath('en', '/posts/my-post') → '/posts/my-post'
 * localePath('es', '/posts/mi-entrada') → '/es/posts/mi-entrada'
 */
export function localePath(locale: string, path: string): string {
	if (/^(?:[a-z]+:)?\/\//i.test(path) || /^(?:mailto:|tel:|#)/i.test(path)) {
		return path
	}
  if (locale === DEFAULT_LOCALE) return path
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `/${locale}${normalized}`
}

/**
 * Astro collection IDs for non-default locales can be prefixed with the locale,
 * for example `es/mi-articulo`. Strip that prefix before building public URLs.
 */
export function entrySlug(entryId: string): string {
  const normalized = entryId.startsWith('/') ? entryId.slice(1) : entryId

  for (const locale of ALL_LOCALES) {
    const prefix = `${locale}/`
    if (normalized.startsWith(prefix)) {
      return normalized.slice(prefix.length)
    }
  }

  return normalized
}

const UI_TRANSLATIONS: Record<string, Record<string, string>> = {
  es: {
    // Area & lifestyle pages
    'Areas & lifestyle': 'Zonas y estilo de vida',
    'Area guide': 'Guía de zona',
    'Lifestyle': 'Estilo de vida',
    'Local highlights': 'Lo más destacado de la zona',
    'What our clients say': 'Lo que dicen nuestros clientes',
    'Frequently asked questions': 'Preguntas frecuentes',
    'Talk to a local expert': 'Hable con un experto local',
    'Thinking about a move here?': '¿Está pensando en mudarse aquí?',
    'Area guides and lifestyle collections from our local team.': 'Guías de zona y colecciones de estilo de vida de nuestro equipo local.',
    'No area guides yet.': 'Todavía no hay guías de zona.',
    'This page is not yet available in your language.': 'Esta página aún no está disponible en su idioma.',
    'Thoughts, stories, and ideas.': 'Ideas, historias y contexto del mercado inmobiliario.',
    'RSS Feed': 'Canal RSS',
    'article': 'artículo',
    'articles': 'artículos',
    'Home': 'Inicio',
    'Properties': 'Propiedades',
    'Posts': 'Artículos',
    'Properties for Sale': 'Propiedades en venta',
    'Properties for Rent': 'Propiedades en alquiler',
    'Areas': 'Zonas',
    'Valuation': 'Valoración',
    'About': 'Sobre nosotros',
    'Contact': 'Contáctanos',
    'Navigate': 'Navegar',
    'Connect': 'Conectar',
    'All Posts': 'Todos los artículos',
    'No posts yet.': 'Todavía no hay artículos.',
    'View All Properties': 'Ver todas las propiedades',
    'Search': 'Buscar',
    'Property type': 'Tipo de propiedad',
    'All types': 'Todos los tipos',
    'Region': 'Región',
    'All regions': 'Todas las regiones',
    'Town / City': 'Ciudad / localidad',
    'All towns & cities': 'Todas las ciudades',
    'Bedrooms': 'Dormitorios',
    'Any bedrooms': 'Cualquier número de dormitorios',
    'Min price': 'Precio mínimo',
    'Max price': 'Precio máximo',
    'Sort by': 'Ordenar por',
    'Price: Low to High': 'Precio: de menor a mayor',
    'Price: High to Low': 'Precio: de mayor a menor',
    'Newest First': 'Más recientes primero',
    'Most Bedrooms': 'Más dormitorios',
    'Search results pages': 'Páginas de resultados de búsqueda',
    'Available in': 'Disponible en',
    'Search blog posts': 'Buscar artículos del blog',
    'Search posts...': 'Buscar artículos...',
    'Enter a search term to find posts.': 'Introduce un término para buscar artículos.',
    'Search filters': 'Filtros de búsqueda',
    'filters active': 'filtros activos',
    'Page not found': 'Página no encontrada',
    'Go back home': 'Volver al inicio',
    "The page you're looking for doesn't exist.": 'La página que buscas no existe.',
    "The category you're looking for doesn't exist.": 'La categoría que buscas no existe.',
    "The tag you're looking for doesn't exist.": 'La etiqueta que buscas no existe.',
    // Category and tag archives ({term} is the term's label)
    'Category': 'Categoría',
    'Tag': 'Etiqueta',
    'post': 'artículo',
    'posts': 'artículos',
    '{term} posts': 'Artículos de {term}',
    'All posts in {term}': 'Todos los artículos de {term}',
    'Posts tagged "{term}"': 'Artículos con la etiqueta "{term}"',
    'All posts tagged with {term}': 'Todos los artículos con la etiqueta {term}',
    'No posts in this category yet.': 'Todavía no hay artículos en esta categoría.',
    'No posts with this tag yet.': 'Todavía no hay artículos con esta etiqueta.',
    "The post you're looking for doesn't exist.": 'El artículo que buscas no existe.',
    'Browse all posts': 'Ver todos los artículos',
    "The property you're looking for doesn't exist.": 'La propiedad que buscas no existe.',
    'Browse all properties': 'Ver todas las propiedades',
    'Featured': 'Destacada',
    'Bathrooms': 'Baños',
    'Area': 'Superficie',
    'Contact Us': 'Contáctanos',
    'Primary action': 'Acción principal',
    'Address': 'Dirección',
    'Phone': 'Teléfono',
    'Enquire about': 'Consulta sobre',
    'Arrange a viewing or ask for details': 'Solicita una visita o pide más detalles',
    'Ask for details or latest availability': 'Pide detalles o la disponibilidad actual',
    'Book a Viewing': 'Reservar visita',
    'Request Viewing': 'Solicitar visita',
    'Request Valuation': 'Solicitar valoración',
    'Ask about this property': 'Preguntar por esta propiedad',
    'Thinking of selling something similar?': '¿Pensando en vender algo parecido?',
    'Chat with the office about this listing': 'Habla con la oficina sobre este inmueble',
    'Chat on WhatsApp': 'Hablar por WhatsApp',
    'I am interested in': 'Me interesa',
    'Use the enquiry form to request a viewing, ask for floorplans, or confirm the latest availability with the team.': 'Usa el formulario para solicitar una visita, pedir planos o confirmar la disponibilidad más reciente con el equipo.',
    'Use the enquiry form to ask questions, request floorplans, or confirm the latest availability with the team.': 'Usa el formulario para hacer preguntas, pedir planos o confirmar la disponibilidad más reciente con el equipo.',
    'Invite owners and landlords to request a valuation while keeping the enquiry form available for buyer questions.': 'Invita a propietarios y arrendadores a solicitar una valoración mientras mantienes el formulario disponible para consultas de compradores.',
    'Use WhatsApp for a faster first contact, then fall back to the enquiry form below if you need a fuller message.': 'Usa WhatsApp para un primer contacto más rápido y recurre al formulario de abajo si necesitas enviar un mensaje más completo.',
    'If you still want details on this listing, use the enquiry form below and the team will come back to you.': 'Si aún quieres detalles sobre este inmueble, usa el formulario de abajo y el equipo te responderá.',
    'Prefer email instead? Use the form below for viewing requests, floorplans, or availability questions.': '¿Prefieres email? Usa el formulario de abajo para visitas, planos o consultas sobre disponibilidad.',
    'Share the details you need and the office can reply with the next step or the latest status.': 'Comparte lo que necesitas y la oficina podrá responder con el siguiente paso o el estado más reciente.',
    'Share a preferred day or time if you want the team to come back with viewing availability.': 'Comparte un día u hora preferidos si quieres que el equipo te responda con disponibilidad para visitas.',
    'Start the conversation': 'Inicia la conversación',
    'Tell us what you need help with': 'Cuéntanos en qué necesitas ayuda',
    'Use the form for buying, selling, renting, valuations, or general office questions. The team can route your enquiry to the right next step.': 'Usa el formulario para compra, venta, alquiler, valoraciones o consultas generales. El equipo puede dirigir tu consulta al siguiente paso correcto.',
    'Speak to a real local team for viewings, valuations, landlord questions, and buyer support.': 'Habla con un equipo local real para visitas, valoraciones, consultas de propietarios y apoyo a compradores.',
    'Call the office': 'Llamar a la oficina',
    'Send an email': 'Enviar un correo',
    'Your details are handled with care and never passed to third parties.': 'Tus datos se tratan con cuidado y nunca se comparten con terceros.',
    'We can help with viewings, valuations, rentals, and buyer questions.': 'Podemos ayudarte con visitas, valoraciones, alquileres y consultas de compradores.',
    'About the office': 'Sobre la oficina',
    'Contact the office directly': 'Contactar la oficina directamente',
    'Name *': 'Nombre *',
    'Email *': 'Correo electrónico *',
    'Phone (optional)': 'Teléfono (opcional)',
    'Message *': 'Mensaje *',
    'Send Enquiry': 'Enviar consulta',
    'Sending...': 'Enviando...',
    'Your enquiry has been sent!': '¡Tu consulta ha sido enviada!',
    'Something went wrong. Please try again.': 'Algo salió mal. Inténtalo de nuevo.',
    'Network error. Please try again.': 'Error de red. Inténtalo de nuevo.',
    'bed': 'hab.',
    'bath': 'baño',
    'No properties found matching your search.': 'No se encontraron propiedades para tu búsqueda.',
    'Similar Properties': 'Propiedades similares',
    'properties found': 'propiedades encontradas',
    'Open fullscreen gallery': 'Abrir galería a pantalla completa',
    'View fullscreen': 'Ver en pantalla completa',
    'Fullscreen photo gallery': 'Galería de fotos a pantalla completa',
    'Close gallery': 'Cerrar galería',
    // Listings, search, home, blog and footer
    'For sale': 'En venta',
    'For rent': 'En alquiler',
    'Garages': 'Garajes',
    'Property overview': 'Resumen de la propiedad',
    'Overview': 'Resumen',
    'Property': 'Propiedad',
    'Previous image': 'Imagen anterior',
    'Next image': 'Imagen siguiente',
    'Property image thumbnails': 'Miniaturas de las imágenes de la propiedad',
    'View image': 'Ver imagen',
    'No properties found': 'No se encontraron propiedades',
    'Try adjusting your filters — a wider location, broader price range, or fewer bedrooms usually reveals more options.': 'Pruebe a ajustar los filtros: una zona más amplia, un rango de precios mayor o menos dormitorios suelen mostrar más opciones.',
    'Browse rentals instead': 'Ver alquileres en su lugar',
    'Current filters': 'Filtros actuales',
    'Looking to': 'Quiero',
    'Buy': 'Comprar',
    'Rent': 'Alquilar',
    'Reset filters': 'Restablecer filtros',
    'Popular options': 'Opciones populares',
    'You may also like': 'También le puede interesar',
    'Boutique real estate': 'Inmobiliaria boutique',
    'A more refined property search experience, with cleaner presentation, sharper marketing, and better communication at every step.': 'Una búsqueda de propiedades más cuidada, con una presentación más clara, un marketing más preciso y una mejor comunicación en cada paso.',
    'Updates': 'Novedades',
    'Crafted for modern real-estate brands': 'Diseñado para marcas inmobiliarias modernas',
    'Email': 'Correo electrónico',
    'Boutique property advisory': 'Asesoría inmobiliaria boutique',
    'All Types': 'Todos los tipos',
    'Location': 'Ubicación',
    'Enter city or neighborhood...': 'Introduzca una ciudad o un barrio...',
    'Browse Properties': 'Ver propiedades',
    'Quick brand highlights': 'Datos destacados de la marca',
    '500+ homes marketed': 'Más de 500 viviendas comercializadas',
    'Faster shortlists, better fit': 'Selecciones más rápidas y más acertadas',
    'Local market sense, cleaner presentation': 'Conocimiento del mercado local, presentación más clara',
    'Featured homes': 'Viviendas destacadas',
    'Selected listings presented with the same editorial care we bring to the rest of the brand.': 'Una selección de propiedades presentada con el mismo cuidado editorial que dedicamos al resto de la marca.',
    'Your recent activity': 'Su actividad reciente',
    'Recently Viewed': 'Vistos recientemente',
    'Related articles': 'Artículos relacionados',
    'Continue reading': 'Seguir leyendo',
    'Browse properties': 'Ver propiedades',
    'Post pagination': 'Paginación de artículos',
    'Newer': 'Más recientes',
    'Page': 'Página',
    'of': 'de',
    'Older': 'Más antiguos',
    'Share this property': 'Compartir esta propiedad',
    'Share': 'Compartir',
    'Property temporarily unavailable': 'Propiedad no disponible temporalmente',
    'Please try again shortly.': 'Inténtelo de nuevo en unos instantes.',
    'View toggle': 'Cambiar vista',
    'Grid view': 'Vista de cuadrícula',
    'Map view': 'Vista de mapa',
    'Open search filters': 'Abrir filtros de búsqueda',
    'Page temporarily unavailable': 'Página no disponible temporalmente',
  },
  fr: {
    // Area & lifestyle pages
    'Areas & lifestyle': 'Quartiers et art de vivre',
    'Area guide': 'Guide de quartier',
    'Lifestyle': 'Art de vivre',
    'Local highlights': 'Les atouts du quartier',
    'What our clients say': 'Ce que disent nos clients',
    'Frequently asked questions': 'Questions fréquentes',
    'Talk to a local expert': 'Parler à un expert local',
    'Thinking about a move here?': 'Vous envisagez de vous installer ici ?',
    'Area guides and lifestyle collections from our local team.': 'Guides de quartier et sélections art de vivre de notre équipe locale.',
    'No area guides yet.': 'Aucun guide de quartier pour l\'instant.',
    'This page is not yet available in your language.': 'Cette page n\'est pas encore disponible dans votre langue.',
    'Thoughts, stories, and ideas.': 'Idées, analyses et histoires autour de l’immobilier.',
    'RSS Feed': 'Flux RSS',
    'article': 'article',
    'articles': 'articles',
    'Home': 'Accueil',
    'Properties': 'Biens',
    'Posts': 'Articles',
    'Properties for Sale': 'Biens à vendre',
    'Properties for Rent': 'Biens à louer',
    'Areas': 'Quartiers',
    'Valuation': 'Estimation',
    'About': 'À propos',
    'Contact': 'Contact',
    'Navigate': 'Navigation',
    'Connect': 'Liens utiles',
    'All Posts': 'Tous les articles',
    'No posts yet.': 'Aucun article pour le moment.',
    'View All Properties': 'Voir tous les biens',
    'Search': 'Recherche',
    'Property type': 'Type de bien',
    'All types': 'Tous les types',
    'Region': 'Région',
    'All regions': 'Toutes les régions',
    'Town / City': 'Ville',
    'All towns & cities': 'Toutes les villes',
    'Bedrooms': 'Chambres',
    'Any bedrooms': 'Nombre de chambres',
    'Min price': 'Prix min',
    'Max price': 'Prix max',
    'Sort by': 'Trier par',
    'Price: Low to High': 'Prix : croissant',
    'Price: High to Low': 'Prix : décroissant',
    'Newest First': 'Plus récents d’abord',
    'Most Bedrooms': 'Le plus de chambres',
    'Search results pages': 'Pages de résultats de recherche',
    'Available in': 'Disponible en',
    'Search blog posts': 'Rechercher dans le blog',
    'Search posts...': 'Rechercher des articles...',
    'Enter a search term to find posts.': 'Saisissez un terme pour rechercher des articles.',
    'Search filters': 'Filtres de recherche',
    'filters active': 'filtres actifs',
    'Page not found': 'Page introuvable',
    'Go back home': 'Retour à l’accueil',
    "The page you're looking for doesn't exist.": 'La page recherchée n’existe pas.',
    "The category you're looking for doesn't exist.": 'La catégorie recherchée n’existe pas.',
    "The tag you're looking for doesn't exist.": 'L’étiquette recherchée n’existe pas.',
    // Category and tag archives ({term} is the term's label)
    'Category': 'Catégorie',
    'Tag': 'Étiquette',
    'post': 'article',
    'posts': 'articles',
    '{term} posts': 'Articles : {term}',
    'All posts in {term}': 'Tous les articles de {term}',
    'Posts tagged "{term}"': 'Articles avec l’étiquette "{term}"',
    'All posts tagged with {term}': 'Tous les articles avec l’étiquette {term}',
    'No posts in this category yet.': 'Aucun article dans cette catégorie pour le moment.',
    'No posts with this tag yet.': 'Aucun article avec cette étiquette pour le moment.',
    "The post you're looking for doesn't exist.": 'L’article recherché n’existe pas.',
    'Browse all posts': 'Voir tous les articles',
    "The property you're looking for doesn't exist.": 'Le bien recherché n’existe pas.',
    'Browse all properties': 'Voir tous les biens',
    'Featured': 'En vedette',
    'Bathrooms': 'Salles de bain',
    'Area': 'Surface',
    'Contact Us': 'Contactez-nous',
    'Primary action': 'Action principale',
    'Address': 'Adresse',
    'Phone': 'Téléphone',
    'Enquire about': 'Demande sur',
    'Arrange a viewing or ask for details': 'Organiser une visite ou demander des détails',
    'Ask for details or latest availability': 'Demander des détails ou la disponibilité actuelle',
    'Book a Viewing': 'Réserver une visite',
    'Request Viewing': 'Demander une visite',
    'Request Valuation': 'Demander une estimation',
    'Ask about this property': 'Demander des informations sur ce bien',
    'Thinking of selling something similar?': 'Vous pensez vendre un bien similaire ?',
    'Chat with the office about this listing': 'Échangez avec l’agence au sujet de ce bien',
    'Chat on WhatsApp': 'Discuter sur WhatsApp',
    'I am interested in': 'Je suis intéressé par',
    'Use the enquiry form to request a viewing, ask for floorplans, or confirm the latest availability with the team.': 'Utilisez le formulaire pour demander une visite, obtenir les plans ou confirmer la disponibilité la plus récente avec l’équipe.',
    'Use the enquiry form to ask questions, request floorplans, or confirm the latest availability with the team.': 'Utilisez le formulaire pour poser vos questions, demander les plans ou confirmer la disponibilité la plus récente avec l’équipe.',
    'Invite owners and landlords to request a valuation while keeping the enquiry form available for buyer questions.': 'Invitez les propriétaires et bailleurs à demander une estimation tout en gardant le formulaire disponible pour les questions d’acheteurs.',
    'Use WhatsApp for a faster first contact, then fall back to the enquiry form below if you need a fuller message.': 'Utilisez WhatsApp pour un premier contact plus rapide, puis le formulaire ci-dessous si vous avez besoin d’un message plus complet.',
    'If you still want details on this listing, use the enquiry form below and the team will come back to you.': 'Si vous voulez toujours des détails sur ce bien, utilisez le formulaire ci-dessous et l’équipe reviendra vers vous.',
    'Prefer email instead? Use the form below for viewing requests, floorplans, or availability questions.': 'Vous préférez l’email ? Utilisez le formulaire ci-dessous pour les visites, les plans ou les questions de disponibilité.',
    'Share the details you need and the office can reply with the next step or the latest status.': 'Partagez les informations dont vous avez besoin et l’agence pourra répondre avec la prochaine étape ou le statut le plus récent.',
    'Share a preferred day or time if you want the team to come back with viewing availability.': 'Indiquez un jour ou un horaire préféré si vous souhaitez que l’équipe vous recontacte avec des disponibilités de visite.',
    'Start the conversation': 'Lancez la conversation',
    'Tell us what you need help with': 'Dites-nous ce dont vous avez besoin',
    'Use the form for buying, selling, renting, valuations, or general office questions. The team can route your enquiry to the right next step.': 'Utilisez le formulaire pour l’achat, la vente, la location, les estimations ou les questions générales. L’équipe pourra orienter votre demande vers la bonne suite.',
    'Speak to a real local team for viewings, valuations, landlord questions, and buyer support.': 'Parlez à une vraie équipe locale pour les visites, estimations, questions de bailleurs et accompagnement acheteur.',
    'Call the office': 'Appeler l’agence',
    'Send an email': 'Envoyer un email',
    'Your details are handled with care and never passed to third parties.': 'Vos coordonnées sont traitées avec soin et ne sont jamais transmises à des tiers.',
    'We can help with viewings, valuations, rentals, and buyer questions.': 'Nous pouvons vous aider pour les visites, estimations, locations et questions acheteurs.',
    'About the office': 'À propos de l’agence',
    'Contact the office directly': 'Contacter l’agence directement',
    'Name *': 'Nom *',
    'Email *': 'Email *',
    'Phone (optional)': 'Téléphone (optionnel)',
    'Message *': 'Message *',
    'Send Enquiry': 'Envoyer la demande',
    'Sending...': 'Envoi...',
    'Your enquiry has been sent!': 'Votre demande a été envoyée !',
    'Something went wrong. Please try again.': 'Un problème est survenu. Veuillez réessayer.',
    'Network error. Please try again.': 'Erreur réseau. Veuillez réessayer.',
    'bed': 'ch.',
    'bath': 'sdb',
    'No properties found matching your search.': 'Aucun bien ne correspond à votre recherche.',
    'Similar Properties': 'Biens similaires',
    'properties found': 'biens trouvés',
    'Open fullscreen gallery': 'Ouvrir la galerie en plein écran',
    'View fullscreen': 'Voir en plein écran',
    'Fullscreen photo gallery': 'Galerie photo en plein écran',
    'Close gallery': 'Fermer la galerie',
    // Listings, search, home, blog and footer
    'For sale': 'À vendre',
    'For rent': 'À louer',
    'Garages': 'Garages',
    'Property overview': 'Aperçu du bien',
    'Overview': 'Aperçu',
    'Property': 'Bien',
    'Previous image': 'Image précédente',
    'Next image': 'Image suivante',
    'Property image thumbnails': 'Miniatures des photos du bien',
    'View image': 'Voir l\'image',
    'No properties found': 'Aucun bien trouvé',
    'Try adjusting your filters — a wider location, broader price range, or fewer bedrooms usually reveals more options.': 'Essayez d\'ajuster vos filtres : une zone plus large, une fourchette de prix plus étendue ou moins de chambres font souvent apparaître davantage de biens.',
    'Browse rentals instead': 'Voir plutôt les locations',
    'Current filters': 'Filtres actuels',
    'Looking to': 'Je souhaite',
    'Buy': 'Acheter',
    'Rent': 'Louer',
    'Reset filters': 'Réinitialiser les filtres',
    'Popular options': 'Options populaires',
    'You may also like': 'Vous aimerez aussi',
    'Boutique real estate': 'Immobilier boutique',
    'A more refined property search experience, with cleaner presentation, sharper marketing, and better communication at every step.': 'Une recherche immobilière plus raffinée, avec une présentation plus claire, un marketing plus affûté et une meilleure communication à chaque étape.',
    'Updates': 'Actualités',
    'Crafted for modern real-estate brands': 'Conçu pour les marques immobilières modernes',
    'Email': 'Email',
    'Boutique property advisory': 'Conseil immobilier boutique',
    'All Types': 'Tous les types',
    'Location': 'Localisation',
    'Enter city or neighborhood...': 'Saisissez une ville ou un quartier...',
    'Browse Properties': 'Voir les biens',
    'Quick brand highlights': 'Points forts de la marque',
    '500+ homes marketed': 'Plus de 500 biens commercialisés',
    'Faster shortlists, better fit': 'Des sélections plus rapides et plus pertinentes',
    'Local market sense, cleaner presentation': 'Connaissance du marché local, présentation plus soignée',
    'Featured homes': 'Biens en vedette',
    'Selected listings presented with the same editorial care we bring to the rest of the brand.': 'Une sélection de biens présentée avec le même soin éditorial que le reste de notre marque.',
    'Your recent activity': 'Votre activité récente',
    'Recently Viewed': 'Consultés récemment',
    'Related articles': 'Articles similaires',
    'Continue reading': 'Continuer la lecture',
    'Browse properties': 'Voir les biens',
    'Post pagination': 'Pagination des articles',
    'Newer': 'Plus récents',
    'Page': 'Page',
    'of': 'sur',
    'Older': 'Plus anciens',
    'Share this property': 'Partager ce bien',
    'Share': 'Partager',
    'Property temporarily unavailable': 'Bien temporairement indisponible',
    'Please try again shortly.': 'Veuillez réessayer dans quelques instants.',
    'View toggle': 'Changer de vue',
    'Grid view': 'Vue en grille',
    'Map view': 'Vue carte',
    'Open search filters': 'Ouvrir les filtres de recherche',
    'Page temporarily unavailable': 'Page temporairement indisponible',
  },
}

const BRAND_TRANSLATIONS: Record<string, Record<string, string>> = {
  es: {
    'Property Search': 'Buscador de Propiedades',
    'My Blog': 'Mi Blog',
  },
  fr: {
    'Property Search': 'Recherche Immobilière',
    'My Blog': 'Mon Blog',
  },
}

/** Whether `text` has an entry for `locale` (some translations equal the English). */
export function hasTranslation(locale: string, text: string): boolean {
  return Object.hasOwn(UI_TRANSLATIONS[locale] ?? {}, text)
}

export function translateLabel(locale: string, text: string): string {
  return UI_TRANSLATIONS[locale]?.[text] ?? text
}

/** translateLabel for a label with a `{term}` placeholder. */
export function translateTermLabel(locale: string, text: string, term: string): string {
  return translateLabel(locale, text).replaceAll('{term}', term)
}

export function translateBrand(locale: string, text: string): string {
  return BRAND_TRANSLATIONS[locale]?.[text] ?? text
}
