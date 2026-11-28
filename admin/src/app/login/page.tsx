import {ViewTransition} from 'react';
import Login from '@/components/login';
export const dynamic='force-dynamic';
export default function Page(){return <ViewTransition enter="admin-page-enter" exit="admin-page-exit" default="none"><Login/></ViewTransition>}
