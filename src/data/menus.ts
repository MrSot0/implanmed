// Menú lateral del área privada. Añadir una opción = añadir una línea aquí.
import type { Role } from '../scripts/auth';

export type MenuIcon = 'home' | 'clipboard' | 'user' | 'lock' | 'inbox' | 'users' | 'grid' | 'left';

export interface MenuItem {
  label: string;
  hint: string;
  href: string;
  icon: MenuIcon;
}

export interface MenuGroup {
  titulo: string;
  /** Si se indica, el grupo solo se muestra a estos roles (la base de datos aplica el permiso real). */
  roles?: Role[];
  items: MenuItem[];
}

export const MENU: MenuGroup[] = [
  {
    titulo: 'Mi cuenta',
    items: [
      { label: 'Inicio', hint: 'Resumen de tu cuenta', href: '/cuenta', icon: 'home' },
      { label: 'Mis solicitudes', hint: 'Estado de tus pedidos', href: '/cuenta/solicitudes', icon: 'clipboard' },
      { label: 'Mis datos', hint: 'Perfil y contacto', href: '/cuenta/perfil', icon: 'user' },
      { label: 'Seguridad', hint: 'Contraseña y sesión', href: '/cuenta/seguridad', icon: 'lock' },
    ],
  },
  {
    titulo: 'Equipo',
    roles: ['soporte', 'admin'],
    items: [
      { label: 'Solicitudes', hint: 'Estados y notas internas', href: '/panel', icon: 'inbox' },
      { label: 'Usuarios', hint: 'Clientes y roles', href: '/panel/usuarios', icon: 'users' },
    ],
  },
  {
    titulo: 'Sitio',
    items: [
      { label: 'Catálogo', hint: 'Armar una nueva solicitud', href: '/productos', icon: 'grid' },
      { label: 'Volver al sitio', hint: 'Página de inicio', href: '/', icon: 'left' },
    ],
  },
];
