export async function prepare(file:File){
  if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("INVALID_FILE");
  if(file.size>8*1024*1024)throw new Error("FILE_TOO_LARGE");
  const img=await createImageBitmap(file).catch(()=>{throw new Error("INVALID_FILE")});
  try {
    const encode=(max:number):Promise<Blob>=>{
      const ratio=Math.min(1,max/Math.max(img.width,img.height)), c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(img.width*ratio));c.height=Math.max(1,Math.round(img.height*ratio));
      const ctx=c.getContext("2d");if(!ctx)throw new Error("INVALID_FILE");
      ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
      return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error("INVALID_FILE")),"image/jpeg",max===640?.8:.92));
    };
    return {upload:await encode(1024),image:await encode(640)};
  } finally { img.close() }
}
export async function captureFrame(video:HTMLVideoElement):Promise<File>{
  const {videoWidth:width,videoHeight:height}=video;
  const canvas=document.createElement("canvas");
  const ratio=Math.min(1,1024/Math.max(width,height));
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  const context=canvas.getContext("2d");
  if(!context||!width||!height)throw new Error("cameraError");
  context.drawImage(video,0,0,canvas.width,canvas.height);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.95));
  if(!blob)throw new Error("cameraError");
  return new File([blob],"camera.jpg",{type:blob.type});
}
