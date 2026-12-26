import type { Metadata } from 'next';
import './globals.css';
const description='Discover Indian BESS tenders, battery energy storage research, lithium-ion battery suppliers, recycling services and professional energy intelligence on Fluxera Energy.';
export const metadata: Metadata = {
 metadataBase:new URL('https://fluxeraenergy.com'),
 title:{default:'BESS Tenders, Battery Marketplace & Energy Intelligence | Fluxera Energy',template:'%s | Fluxera Energy'},
 description,icons:{icon:{url:'/fluxera.jpeg',type:'image/jpeg'}},
 openGraph:{type:'website',siteName:'Fluxera Energy',description,images:['/fluxera.jpeg'],locale:'en_IN'},
 twitter:{card:'summary',description,images:['/fluxera.jpeg']},robots:{index:true,follow:true}
};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en-IN"><body>{children}</body></html>}
