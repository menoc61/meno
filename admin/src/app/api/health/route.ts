import {NextResponse} from 'next/server';
export function GET(){return NextResponse.json({status:'ok',service:'meno-control'},{headers:{'Cache-Control':'no-store'}})}
