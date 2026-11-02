import './globals.css';
import EnvBanner from '../components/common/EnvBanner';

export const metadata = {
  title: 'Super Techos - Control de Obras',
  description: 'Sistema de control de obras de impermeabilización',
  manifest: '/manifest.json',
  themeColor: '#CC0000',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Super Techos',
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-192.png',
  },
};

// v8.19.15: banner global de entorno (NEXT_PUBLIC_ENV_LABEL). Vive en components/common/EnvBanner.jsx
// porque necesita usePathname: se oculta en /red-sucursales (plataforma que ve el cliente).

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>
        <EnvBanner />
        {children}
      </body>
    </html>
  );
}
