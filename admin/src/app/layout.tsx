import type {Metadata} from 'next';
import {Manrope, DM_Sans} from 'next/font/google';
import './globals.css';

const manrope = Manrope({subsets:['latin'], variable:'--font-manrope', weight:['400','500','600','700','800']});
const dmSans = DM_Sans({subsets:['latin'], variable:'--font-dm-sans', weight:['400','500','600','700']});

export const metadata:Metadata={title:'Meno Control — MenoCorp',description:'MenoCorp administration workspace',robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" className={`${manrope.variable} ${dmSans.variable}`}><body>{children}</body></html>}
