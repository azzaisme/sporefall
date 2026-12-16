"""Bake short-range visibility on production geometry. Run node sculpt-export.mjs first."""
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path
import bpy, math, base64, json, numpy as np
folder=Path('release/sculpts')
bpy.ops.wm.read_factory_settings(use_empty=True)
names=['Beacon','Vanta','Lantern','Rimewing','Stingbud','Rattleback','Whiteout','Queen Vesper','Sexton']
rays=[]
for i in range(32):
    z=(i+.5)/16-1
    r=math.sqrt(1-z*z)
    rays.append(Vector((r*math.cos(i*2.399963),r*math.sin(i*2.399963),z)))
result=[]
for id,name in enumerate(names):
    with (folder/f'{id}.bin').open('rb') as f:
        n,m=map(int,np.fromfile(f,np.uint32,2))
        verts=np.fromfile(f,np.float32,n*6).reshape(n,6)
        faces=np.fromfile(f,np.uint32,m).reshape(-1,3)
        mapped=np.fromfile(f,np.uint32)
    # PlayCanvas sheets have two draw windings. Only one is needed for baking.
    _,keep=np.unique(np.sort(faces,axis=1),axis=0,return_index=True)
    faces=faces[keep]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts[:,:3].tolist(),[],faces.tolist())
    mesh.validate()
    mesh.update()
    entity=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(entity)
    entity.rotation_euler.x=math.pi/2
    entity.location=(8*(id%3-1),8*(1-id//3),0)
    tree=BVHTree.FromPolygons(verts[:,:3].tolist(),faces.tolist(),all_triangles=True)
    radius=[.49,1.1,.24,.45,.24,.45,.84,.81,.73][id]
    ao=[]
    for pt in mesh.vertices:
        p=pt.co.copy()
        visibility=0.
        for d in rays:
            hit=tree.ray_cast(p+d*(.006*radius),d,radius)[3]
            visibility+=1 if hit is None else min(1,(hit/radius)**1.33)
        ao.append(min(1.,visibility/22.))
    data=np.array(ao)
    # One-ring bilateral filter suppresses outliers on small scrolls.
    a,b=faces[:,[0,1,2]].flatten(),faces[:,[1,2,0]].flatten()
    data=data*.71+.29*(np.bincount(a,weights=data[b],minlength=n)+data)/(np.bincount(a,minlength=n)+1)
    attr=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    col=np.ones((n,4),np.float32)
    col[:,:3]=np.power(verts[:,3:]/255,2.2)*(.18+.82*data[:,None])
    attr.data.foreach_set('color',col.ravel())
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    pigment=nodes.new('ShaderNodeVertexColor')
    pigment.layer_name='Pigment'
    mat.node_tree.links.new(pigment.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(mat)
    result.append(base64.b64encode(np.round(data*255).astype('uint8').tobytes()).decode())
    print(name,n,len(faces),np.percentile(data,[5,50,95]),flush=True)
bpy.ops.wm.save_as_mainfile(filepath=str((folder/'Sporefall.blend').resolve()),compress=True)
Path('occlusion.json').write_text(json.dumps(result))
