# ISD Photo Studio

Chỉnh ảnh kiểu các app filter "thời trước AI": chỉnh sáng/màu, bộ lọc dựng sẵn, và **Làm đẹp 1 chạm**
(làm mịn da, sáng da, hồng hào, sắc mắt). Chỉnh xong xem trước (kéo so sánh Trước/Sau) và tải về JPG/PNG.

Mở từ app **ISD Tools** → thẻ **Photo Studio** (nhóm Hình ảnh), hoặc URL `/odoo/isd-photo-studio`.

## Cách hoạt động

Mọi xử lý chạy **trên trình duyệt của người dùng**, server chỉ phục vụ file tĩnh:

| Phần | Kỹ thuật |
|---|---|
| Chỉnh cơ bản + bộ lọc | WebGL fragment shader (realtime) |
| Tìm khuôn mặt | MediaPipe Face Landmarker 1.2.3 (Apache-2.0), wasm + model nằm sẵn trong `static/lib/mediapipe` |
| Làm mịn da | Mask da (màu da học từ khuôn mặt, trừ mắt/mày/môi) + Fast Guided Filter giữ cạnh |

- Không gọi dịch vụ AI / API trả phí nào, không cần internet lúc chạy.
- Ảnh không được upload lên server, không lưu vào database.
- Không phải AI tạo sinh: không sửa dáng mặt, không vẽ lại da.

## Cài đặt trên server riêng

**Không cần cài thêm gì trên server**: không có thư viện Python, không có package hệ thống,
không có dịch vụ ngoài. Chỉ cần:

1. Odoo 18 và module `isd_tool` (cùng repo `isd_tools`).
2. Copy thư mục `isd_photo_studio` vào addons path (cùng chỗ với `isd_tool`), ví dụ:
   ```bash
   sudo rsync -a --delete --exclude='__pycache__' \
       ~/addons-system/isd_tools/isd_photo_studio/ ~/custom-addons/isd_photo_studio/
   ```
3. Cập nhật danh sách app rồi cài:
   ```bash
   odoo-bin -c /etc/odoo/odoo.conf -d <DB> -i isd_photo_studio --stop-after-init --no-http
   sudo systemctl restart odoo
   ```
   (hoặc vào Apps → Update Apps List → cài "ISD Photo Studio").

### Kiểm tra nếu chạy sau Nginx / reverse proxy

Model và wasm được tải từ `/isd_photo_studio/static/lib/mediapipe/` (~18 MB, chỉ tải lần đầu bấm
"Làm đẹp", sau đó trình duyệt cache).

- File `.wasm` phải trả về header `Content-Type: application/wasm`. Odoo tự trả đúng; nếu Nginx tự phục vụ
  thư mục static thì cần có trong `mime.types`:
  ```nginx
  types { application/wasm wasm; }
  ```
- Nếu có giới hạn kích thước response / timeout thì cho phép file ~14 MB.
- Bật gzip cho `application/wasm` để tải nhanh hơn (tuỳ chọn).
- Nếu có Content-Security-Policy riêng: cần cho phép `'wasm-unsafe-eval'` trong `script-src`.

## Yêu cầu phía người dùng

Trình duyệt hiện đại có WebGL và WebAssembly: Chrome/Edge/Firefox/Safari bản 2022 trở lên.
Ảnh tối đa 25 MB, cạnh dài tự giới hạn 4096 px.

Nếu không tải được bộ nhận diện khuôn mặt, nút Làm đẹp vẫn chạy và làm mịn theo màu da.

## Phát triển

- Thông số bộ lọc: `static/src/js/presets.js`
- Shader chỉnh màu: `static/src/js/gl_renderer.js`
- Thuật toán làm đẹp: `static/src/js/beauty.js`
- Test: `--test-tags /isd_photo_studio` (tour cần `websocket-client` và Chrome)
