"""Attach the three secondary meshes to the Blender inspection file."""
import bpy, math, json, numpy as np
from pathlib import Path
root=Path('release/sculpts')
bpy.ops.wm.open_mainfile(filepath=str((root/'Sporefall.blend').resolve()))
for segment,host in zip(json.loads((root/'extras.json').read_text()),['Rimewing','Stingbud','Queen Vesper']):
    name=segment['name']
    points=np.asarray(segment['p'],np.float32).reshape(-1,3)
    colors=np.asarray(segment['c'],np.float32).reshape(-1,4)
    faces=np.asarray(segment['f']).reshape(-1,3)
    _,ids,inv=np.unique(np.round(points,6),axis=0,return_index=True,return_inverse=True)
    faces=inv.ravel()[faces]
    _,keep=np.unique(np.sort(faces,axis=1),axis=0,return_index=True)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(points[ids].tolist(),[],faces[keep].tolist())
    mesh.validate()
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent=bpy.data.objects[host]
    attr=mesh.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
    rgba=colors[ids]/255.
    rgba[:,:3]=np.power(rgba[:,:3],2.2)
    rgba[:,3]=1
    attr.data.foreach_set('color',rgba.ravel())
    mesh.materials.append(bpy.data.materials[host])
# Keep the editable inspection models smooth across the closely spaced rings.
# The production meshes use their analytical normals in the PlayCanvas build.
for obj in bpy.data.objects:
    mesh=obj.data
    mesh.polygons.foreach_set("use_smooth",np.ones(len(mesh.polygons),dtype=np.bool_))
    mesh.set_sharp_from_angle(angle=math.radians(52))
    mesh.update()
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        s=area.spaces.active
        s.shading.color_type='VERTEX'
        s.shading.show_cavity=True
        s.shading.cavity_type='WORLD'
        s.region_3d.view_distance=29
        s.region_3d.view_location=(0,0,1)
        from mathutils import Euler
        s.region_3d.view_rotation=Euler((math.radians(41),0,math.radians(8)),'XYZ').to_quaternion()
bpy.ops.wm.save_as_mainfile(filepath=str(Path('release/Sporefall-045.blend').resolve()),compress=True)
bpy.ops.wm.open_mainfile(filepath=str(Path('release/Sporefall-045.blend').resolve()))
assert len(bpy.data.objects)==12
for obj in bpy.data.objects:
    assert len(obj.data.vertices)>0 and obj.data.color_attributes.get('Pigment') is not None
    print(obj.name,len(obj.data.vertices),'points',len(obj.data.polygons),'faces')
