import {NextRequest,NextResponse} from 'next/server';
import {checkOrigin,failure} from '@/lib/security';
import {destroySession} from '@/lib/auth';
export async function POST(request:NextRequest){try{checkOrigin(request);await destroySession();return NextResponse.json({ok:true})}catch(e){return failure(e)}}
