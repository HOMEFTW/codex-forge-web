const {test}=require('node:test'),assert=require('node:assert/strict');
test('screenshots accept only bounded JPEG images and preserve capture dimensions and download time',async()=>{
 const {screenshotImage}=await import('../src/screenshot.js'),value={mime:'image/jpeg',data:Buffer.from([255,216,255,217]).toString('base64'),width:1920,height:1080,capturedAt:'2026-11-30T01:00:00Z',displayName:'主显示器'};
 const image=screenshotImage(value);assert.equal(image.blob.type,'image/jpeg');assert.equal(image.blob.size,4);assert.equal(image.width,1920);assert.equal(image.height,1080);assert.match(image.name,/2026-11-30T01-00-00/);
 for(const patch of [{mime:'image/svg+xml'},{data:Buffer.from('invalid').toString('base64')},{width:3840},{height:0},{capturedAt:'not-a-date'},{data:'a'.repeat(699053)}])assert.throws(()=>screenshotImage({...value,...patch}));
});
