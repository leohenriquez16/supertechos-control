// Portal para el banco: título, descripción, manifest e iconos propios (el resto del ERP conserva los del layout raíz).
// Nada de Super Techos en lo que ve el banco: el manifest raíz (/manifest.json) se reemplaza por el de Banreservas.
export const metadata = {
  title: 'Programa Nacional de Pintura · Banreservas',
  description: 'Oficinas Comerciales Banreservas: levantamientos de pintura, medidas, fotos y documentos por oficina.',
  manifest: '/rs-brand/manifest.json',
  icons: { icon: '/rs-brand/favicon.png', apple: '/rs-brand/icon-192.png' },
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'Pintura Banreservas' },
};

export const viewport = { themeColor: '#264E72' };

export default function RedSucursalesLayout({ children }) {
  return children;
}
