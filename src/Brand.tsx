/** Product mark from the Meno app board; separate from Meno Corp's M ribbon. */
export function Mark({size=36}:{size?:number}){
  return <img src="/brand/meno-product-mark-colour.svg" width={size} height={Math.round(size*167/188)} alt="" aria-hidden="true"/>;
}
export function CompanyMark({size=30}:{size?:number}){
  return <img src="/brand/menocorp-mark-colour.svg" width={size} height={Math.round(size*224/372)} alt="" aria-hidden="true"/>;
}
export function Wordmark(){
  return <span className="wordmark"><Mark/><b>Meno</b></span>;
}
export function EffectImage({look='studio',className=''}:{look?:string;className?:string}){
  return <div role="img" aria-label={`${look} illustrative effect portrait`} className={`effect-image effect-image-${look} ${className}`}/>;
}
