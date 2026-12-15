declare module "*/opengame-lighting/helpers/light-pool.js" {
  type Point = {x:number,y:number,z:number}
  type Source = Point & {id:import("./world").Item,range:number,intensity:number,color:number[]}
  type Slot = Point & {sourceId:Source["id"]|null,intensity:number,color?:number[]}
  export function createLightPool(config:{size:number,hysteresis:number,fadeSeconds:number}):{
    size:number
    update(dt:number,sources:Source[],viewer:Point):Slot[]
  }
}
