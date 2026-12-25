// 鲲的身体：一条在三维里弯的脊柱，外面套一圈扁的截面。画面、受击点、铁链和钉子都从这里取位置。
import { PI, clamp01, mix, smooth } from './boss-kit';

/** 贴图上半边身宽，从吻端到尾尖等距取 41 处，单位是整张图宽。量自 whole.webp。 */
const HALF=[0,.129,.192,.241,.28,.316,.346,.372,.394,.414,.429,.439,.445,.446,.443,.436,.429,.422,.41,.398,.379,.356,.331,.305,.278,.249,.22,.19,.16,.129,.098,.071,.069,.31,.398,.446,.475,.492,.494,.483,.3];
export const BODY_W=435, BODY_H=753;
/** 姿势以这一处为准，两眼之间偏后。 */
export const PIVOT=.27;
/** 尾柄和尾鳍的分界。 */
export const STOCK=.81;

export const halfAt=(s:number)=>{
  const k=clamp01(s)*40, i=Math.min(39,Math.floor(k));
  return mix(HALF[i],HALF[i+1],k-i);
};

/**
 * x、y 是画面像素，z 朝镜头为正。pitch 正值是把头抬向镜头，roll 正值是右侧往下沉。
 * curl 让身子往一边弯，arch 是拱背（正）或塌腰（负）。
 */
export interface Pose {
  x:number; y:number; z:number;
  yaw:number; pitch:number; roll:number; curl:number; arch:number;
  size:number;
  /** 尾巴上下拍的幅度。 */
  flap:number;
  jaw:number;
}
export type Channel=keyof Pose;

export interface Vec { x:number; y:number; z:number }
/** 脊柱上的一处。f 朝头，n 朝身体右侧，u 朝背。rx、rz 是半宽和半厚。 */
export interface Joint extends Vec {
  fx:number; fy:number; fz:number;
  nx:number; ny:number; nz:number;
  ux:number; uy:number; uz:number;
  rx:number; rz:number;
}

export const LENS=1150, EYE_Y=430;
/** 透视。离镜头越近越大，也越往四周散开。 */
export function project(p:Vec):{x:number;y:number;z:number;k:number} {
  const k=LENS/Math.max(180,LENS-p.z);
  return {x:450+(p.x-450)*k,y:EYE_Y+(p.y-EYE_Y)*k,z:p.z,k};
}
/** 云海的高度。低于它的部分沉在云里，只剩影子。 */
export const SEA=-560;

const JOINTS=48;
const blank=():Joint=>({x:0,y:0,z:0,fx:0,fy:1,fz:0,nx:1,ny:0,nz:0,ux:0,uy:0,uz:1,rx:0,rz:0});

const KEYS=Object.keys(blank()) as (keyof Joint)[];

export class KunRig {
  readonly joints:Joint[]=Array.from({length:JOINTS+1},blank);
  size=2;
  beat=0;

  /** 按姿势重排整条脊柱。从支点往头尾两边积分。 */
  build(p:Pose,t:number) {
    this.size=p.size;
    const ds=BODY_H*p.size/JOINTS, at=Math.round(PIVOT*JOINTS);
    const flapAt=(s:number)=>p.flap*Math.sin(this.beat-3.4*s)*smooth((s-.2)*1.3);
    const orient=(j:Joint,s:number)=>{
      const d=s-PIVOT;
      const yaw=p.yaw+p.curl*d*(d>0?1:.35), pitch=p.pitch+(d>0?p.arch*d:p.arch*d*.4)+flapAt(s);
      const roll=p.roll*(1-.25*Math.max(0,d));
      const ca=Math.cos(yaw), sa=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
      j.fx=-sa*cp; j.fy=ca*cp; j.fz=sp;
      const ux=sa*sp, uy=-ca*sp, uz=cp, cr=Math.cos(roll), sr=Math.sin(roll);
      j.nx=ca*cr-ux*sr; j.ny=sa*cr-uy*sr; j.nz=-uz*sr;
      j.ux=ux*cr+ca*sr; j.uy=uy*cr+sa*sr; j.uz=uz*cr;
      const breath=1+.012*Math.sin(t*1.5-s*3);
      j.rx=halfAt(s)*BODY_W*p.size*breath;
      // 头和背是厚的，尾柄近圆，尾鳍是一片板。
      const thick=s<.7?.62:s<STOCK-.02?mix(.62,1,(s-.7)/.09):.05;
      j.rz=j.rx*thick;
    };
    const mid=this.joints[at];
    mid.x=p.x; mid.y=p.y; mid.z=p.z;
    orient(mid,at/JOINTS);
    for(const dir of [-1,1]) for(let i=at+dir;i>=0&&i<=JOINTS;i+=dir) {
      const a=this.joints[i-dir], j=this.joints[i];
      orient(j,i/JOINTS);
      const step=-dir*ds*.5;
      j.x=a.x+(a.fx+j.fx)*step; j.y=a.y+(a.fy+j.fy)*step; j.z=a.z+(a.fz+j.fz)*step;
    }
  }

  at(s:number):Joint {
    const k=clamp01(s)*JOINTS, i=Math.min(JOINTS-1,Math.floor(k)), v=k-i, a=this.joints[i], b=this.joints[i+1], o=blank();
    for(const c of KEYS) o[c]=mix(a[c],b[c],v);
    return o;
  }

  /** 背上的一点。q 是离脊线多远（-1～1 对应左右两侧），lift 是离开皮肤多高。 */
  skin(s:number,q:number,lift=0):Vec&{nx:number;ny:number;nz:number} {
    const j=this.at(s), a=q*PI/2, sn=Math.sin(a), cs=Math.cos(a);
    let nx=j.nx*sn/Math.max(1,j.rx)+j.ux*cs/Math.max(1,j.rz), ny=j.ny*sn/Math.max(1,j.rx)+j.uy*cs/Math.max(1,j.rz), nz=j.nz*sn/Math.max(1,j.rx)+j.uz*cs/Math.max(1,j.rz);
    const l=Math.hypot(nx,ny,nz)||1;
    nx/=l; ny/=l; nz/=l;
    return {x:j.x+j.nx*j.rx*sn+j.ux*j.rz*cs+nx*lift,y:j.y+j.ny*j.rx*sn+j.uy*j.rz*cs+ny*lift,z:j.z+j.nz*j.rx*sn+j.uz*j.rz*cs+nz*lift,nx,ny,nz};
  }

  /** 平放在背上的一块板。a 向右、b 向尾、h 向上，都是像素。 */
  plate(s:number,shift:number,lift:number,tilt:number) {
    const j=this.at(s), c=Math.cos(tilt), d=Math.sin(tilt);
    const nx=j.nx*c-j.ux*d, ny=j.ny*c-j.uy*d, nz=j.nz*c-j.uz*d;
    const ux=j.ux*c+j.nx*d, uy=j.uy*c+j.ny*d, uz=j.uz*c+j.nz*d;
    const x=j.x+j.nx*shift+j.ux*(j.rz+lift), y=j.y+j.ny*shift+j.uy*(j.rz+lift), z=j.z+j.nz*shift+j.uz*(j.rz+lift);
    return (a:number,b:number,h:number):Vec=>({x:x+nx*a-j.fx*b+ux*h,y:y+ny*a-j.fy*b+uy*h,z:z+nz*a-j.fz*b+uz*h});
  }
}

/** 云里的部分有多深，0 露在外面，1 只剩影子。 */
export const sunk=(z:number)=>smooth((SEA+90-z)/300);
