import {notFound} from 'next/navigation';
import {adminPage} from '@/lib/page';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{section:string}>}){const {section}=await params;if(!['accounts','integrations','pricing','prompts','audit','finance','notifications'].includes(section))notFound();return adminPage(section)}
