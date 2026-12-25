import type { MetadataRoute } from 'next';
// Static section routes only: dynamic record detail links are query-based and
// deliberately canonicalized to their parent section.
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ['','tenders','news','research','marketplace','recycling','companies','about','privacy']
    .map(section=>({url:'https://fluxeraenergy.com/'+(section?section+'/':''),changeFrequency:section==='privacy'?'yearly':section==='news'||section==='tenders'?'daily':'weekly'}));
}
