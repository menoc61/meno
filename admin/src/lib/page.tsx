import {ViewTransition} from 'react';
import {redirect} from 'next/navigation';
import {requireAdmin} from './auth';
import {ServiceError} from './security';
import Console from '@/components/console';
export async function adminPage(section:string){let profile;try{profile=await requireAdmin()}catch(e){if(e instanceof ServiceError&&(e.status===401||e.status===403))redirect('/login');throw e}return <ViewTransition enter="admin-page-enter" exit="admin-page-exit" default="none"><Console profile={{id:profile.id,email:profile.email}} section={section}/></ViewTransition>}
