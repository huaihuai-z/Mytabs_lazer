// Map score seconds to recording seconds. Outside the anchors use unit slope.
export function mapped(t,points,inverse=false){
    let x=inverse?1:0,y=1-x;
    let i=0;
    while(i<points.length && points[i][x]<=t)i++;
    const a=points[i-1],b=points[i];
    if(!a&&!b)return [t,1];
    if(!a||!b){const p=a||b;return [t-p[x]+p[y],1]}
    const slope=(b[y]-a[y])/(b[x]-a[x]);
    return [a[y]+(t-a[x])*slope,slope];
}
export function validPoints(list){
    return Array.isArray(list)&&list.every((p,i)=>Array.isArray(p)&&p.length===2&&
        p.every((n,k)=>Number.isFinite(n)&&n>=0&&(!i||n-list[i-1][k]>.001)));
}
export function secondsToTick(seconds,mapper,end){
    let l=0,r=Math.ceil(end);
    while(l<r){const mid=(l+r)>>>1;if(mapper(mid)<seconds)l=mid+1;else r=mid}
    return l;
}
