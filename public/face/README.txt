Files that let a browser find one person's photos from a selfie. The browser downloads them only when someone takes the selfie.

yunet.*.onnx finds faces. It is face_detection_yunet_2026may.onnx from OpenCV Zoo, unchanged. MIT, see yunet-license.txt.

sface.*.onnx turns a face into 128 numbers. It is face_recognition_sface_2021dec_int8bq.onnx from OpenCV Zoo. Apache 2.0, see sface-license.txt. Changed: every graph input except "data" was removed, because the original lists its weights as inputs and the runtime then refuses to run it.

ort-*/ is onnxruntime-web, copied from node_modules by scripts/build-client.ts. MIT, see onnxruntime-license.txt.
