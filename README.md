# SSO cho DA1–DA4

Thư mục này chứa trang đăng nhập chung cho project Supabase **HMNC_DND**. Bốn ứng dụng giữ lối vào khách. Tab đã đăng nhập vào trang chung có thể cấp phiên cho ứng dụng khác trong cùng trình duyệt mà không cần nhập lại mật khẩu. Người dùng có thể được hỏi cấp quyền khi mở một ứng dụng lần đầu.

## Cấu hình Supabase

1. Deploy thư mục `HMNC_SSO` lên hosting tĩnh có HTTPS. Có thể dùng Render Static Site. Đặt **Authentication → URL Configuration → Site URL** thành URL gốc của trang này.
2. Trong **Authentication → OAuth Server**, bật OAuth 2.1 Server và đặt **Authorization Path** là `/index.html`. Để chế độ đăng ký client động tắt.
3. Kiểm tra project đang dùng khóa ký bất đối xứng (ví dụ ES256) trước khi dùng scope `openid`. Với tài khoản thử nghiệm, tạo người dùng email/mật khẩu trong **Authentication → Users** hoặc dùng tài khoản đã có.
4. Trong **Authentication → OAuth Apps**, tạo bốn client **Public** tên DA1, DA2, DA3, DA4. Mỗi client dùng phương thức xác thực token `none`. Thêm đúng URL HTTPS của từng app nối với `/login/index.html` vào trường **Redirect URIs**. Giữ tiền tố đường dẫn nếu app được host trong thư mục con.
5. Chép từng **Client ID** và danh sách callback tương ứng vào [config.mjs](./config.mjs). Chép Client ID riêng vào `login/sso-config.mjs` của từng app theo bảng dưới đây rồi triển khai lại. Project URL và publishable key đã được cấu hình. Các URL callback cần trùng khớp với Dashboard, kể cả port và đường dẫn.

| App | Vị trí cấu hình client |
| --- | --- |
| DA1 | `HMNC_DA1_SVM/frontend/login/sso-config.mjs` |
| DA2 | `HMNC_DA2_SVM/frontend/login/sso-config.mjs` |
| DA3 | `HMNC_DA3_RT/frontend/login/sso-config.mjs` |
| DA4 | `HMNC_DA4/frontend/public/login/sso-config.mjs` |

Các nút liên kết trong menu dùng URL trang chủ của từng app. Người dùng chọn **Đăng nhập qua HMNC SSO** trên app chưa có phiên, hoặc chọn tiếp tục với tư cách khách.

## Chạy thử

Có thể phục vụ trang SSO từ workspace bằng `python -m http.server 8090 --bind 127.0.0.1 --directory HMNC_SSO`. Khi thử qua HMNC_DND, **Site URL** phải trỏ đến trang SSO có thể truy cập từ trình duyệt. Đăng ký thêm callback localhost cụ thể của từng app nếu chạy frontend cục bộ. Tránh đổi Site URL của một hệ thống đang phục vụ người dùng chỉ để chạy thử.

1. Từ DA1, chọn SSO, đăng nhập bằng tài khoản thử nghiệm và cấp quyền cho DA1.
2. Mở DA2 trong cùng trình duyệt, chọn SSO. Trang chung dùng lại phiên hiện có. Lặp lại với DA3 và DA4.
3. Dùng một cửa sổ riêng tư để kiểm tra lối vào khách trên từng app.
4. Đăng xuất khỏi một app để xóa phiên trên app đó. Để xóa phiên đăng nhập trung tâm, mở trang HMNC SSO và bấm **Đăng xuất phiên trung tâm**. Các app đã có phiên riêng cần được đăng xuất riêng.

## Lịch sử tài khoản

[history.sql](./history.sql) tạo bốn bảng trong HMNC_DND. Mỗi bảng giới hạn quyền theo auth.uid() và client_id của OAuth. Khi thay client, cập nhật cả chính sách trong PostgreSQL và cấu hình ứng dụng.

| Bảng | Nội dung |
| --- | --- |
| da1_history | Dự đoán Iris thủ công và theo tệp |
| da2_history | Nhãn dự đoán, độ tin cậy, nguồn và kernel |
| da3_history | Dự báo PM2.5 theo trạm, mô hình và thời điểm |
| da4_history | Phim đã mở trang chi tiết |

Ứng dụng hiển thị tối đa 100 bản ghi gần nhất. Xóa lịch sử áp dụng cho toàn bộ bản ghi của người dùng trong dự án đó. Dữ liệu cũ của khách và danh sách yêu thích MovieMatch vẫn ở trình duyệt.
