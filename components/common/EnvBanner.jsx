'use client';
// v8.19.15: banner global de entorno. Si NEXT_PUBLIC_ENV_LABEL está seteada
// (típicamente en .env.local o previews), muestra una franja superior centrada
// para que no confundas el entorno de pruebas con producción. En prod la
// variable no existe → el banner no se renderiza.
// Se oculta en /red-sucursales: esa ruta es la plataforma que ve el cliente (Banreservas).
import { usePathname } from 'next/navigation';

const RUTAS_CLIENTE = ['/red-sucursales'];

export default function EnvBanner() {
  const label = process.env.NEXT_PUBLIC_ENV_LABEL;
  const pathname = usePathname();
  if (!label || RUTAS_CLIENTE.some(r => pathname && pathname.startsWith(r))) return null;
  return (
    <div
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 9999,
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        background: 'repeating-linear-gradient(45deg,#facc15,#facc15 10px,#000 10px,#000 20px)',
        padding: '4px 0',
      }}
    >
      <div
        style={{
          background: '#facc15',
          color: '#000',
          fontWeight: 900,
          fontSize: 11,
          letterSpacing: '0.15em',
          textTransform: 'uppercase',
          padding: '4px 14px',
          border: '2px solid #000',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        ⚠ {label} ⚠
      </div>
    </div>
  );
}
