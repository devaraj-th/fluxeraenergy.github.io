import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { metadataBase:new URL('https://fluxeraenergy.com'), title: {default:'Fluxera Energy | India’s energy intelligence & marketplace',template:'%s | Fluxera Energy'}, description:'Discover energy tenders, research, technologies, suppliers and recycling opportunities across India.', icons:{icon:{url:'/fluxera.jpeg',type:'image/jpeg'}},openGraph:{images:['/fluxera.jpeg']},robots:{index:true,follow:true} };
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body>{children}</body></html>}
