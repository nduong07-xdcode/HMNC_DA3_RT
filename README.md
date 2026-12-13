# Khí Quyển · Dự báo PM2.5 Bắc Kinh

Ứng dụng dự báo nồng độ PM2.5 sau một giờ cho 12 trạm. Thời gian trên dashboard là giờ quan trắc lịch sử tại Bắc Kinh (UTC+8) được simulator phát lại. Giao diện tiếng Việt, truy cập công khai.

[Mở dashboard trực tuyến](https://hmnc-da3-rt-api.onrender.com) · [Swagger của Forecast API](https://hmnc-da3-rt-api.onrender.com/docs) · [Project trên Render](https://dashboard.render.com/project/prj-dcf7cpfb9u1s738kv250)

Swagger của từng mô hình cho phép kiểm tra metadata và gọi dự báo trực tiếp. [Random Forest](https://hmnc-da3-rt-api.onrender.com/models/random_forest/docs) · [Voting](https://hmnc-da3-rt-api.onrender.com/models/voting/docs) · [Stacking](https://hmnc-da3-rt-api.onrender.com/models/stacking/docs)

## Chạy trên máy

Dùng Python 3.12.6. Repository đã có trọng số của cả ba mô hình. Tại thư mục gốc, trên Windows PowerShell:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m scripts.dev
```

Trên Linux/macOS dùng `.venv/bin/python` sau khi tạo môi trường. Mở [dashboard](http://127.0.0.1:8100) hoặc [Swagger của Forecast API](http://127.0.0.1:8100/docs). Lệnh khởi động một tiến trình FastAPI. Dùng Ctrl+C để dừng. Chạy kiểm thử bằng `python -m pytest -q` trong môi trường đã cài.

## Kiến trúc

Một Web Service FastAPI phục vụ dashboard tại `/`, Forecast API tại `/api/v1` và ba API mô hình tại `/models/{tên}`. Trình duyệt gọi API cùng origin. Backend nhận WebSocket từ simulator bên ngoài và gọi hàm dự báo của từng mô-đun trong cùng tiến trình.

| Mô-đun | API | Phương pháp |
| --- | --- | --- |
| Random Forest | `/models/random_forest` | Rừng cây hồi quy |
| Voting | `/models/voting` | Trung bình dự báo RF, Extra Trees và histogram gradient boosting theo trọng số 0,40 / 0,35 / 0,25 |
| Stacking | `/models/stacking` | Ridge kết hợp dự báo của ba bộ học trên khoảng thời gian giữ riêng |

Mỗi tiền tố mô hình cung cấp `GET /health`, `GET /v1/model`, `POST /v1/predict` và Swagger tại `/docs`. Payload dự báo gồm `schema_version` và `rows` cho tối đa 12 trạm. Mỗi hàng chứa `station` và `values` theo đúng thứ tự `feature_columns` trong metadata. Giá trị thiếu biểu diễn bằng JSON null.

Mỗi mô-đun có mã huấn luyện, trọng số và metadata riêng. Khi khởi động, ứng dụng kiểm tra schema và checksum rồi nạp mỗi mô hình một lần. API mô hình và consumer dùng chung đối tượng đã nạp. Hàng đợi riêng giữ batch mới nhất cho từng mô hình.

### API công khai

| Endpoint GET | Dữ liệu trả về |
| --- | --- |
| `/health`, `/api/v1/status` | Trạng thái WebSocket, session, sequence, số giờ đã đệm, số trạm đủ dữ liệu và trạng thái từng model |
| `/api/v1/model` | Phiên bản, các khoảng huấn luyện, tên đặc trưng và chỉ số validation/test theo trạm |
| `/api/v1/observations/latest` | Batch quan trắc gần nhất |
| `/api/v1/forecasts/latest?model=voting` | Dự báo +1h từ batch hiện tại |
| `/api/v1/forecasts/Dongsi?model=stacking` | Dự báo theo trạm |
| `/api/v1/dashboard?station=Dongsi&model=random_forest&hours=24` | Snapshot đồng nhất cho KPI, biểu đồ và bảng so sánh |

Consumer đọc `/api/v1/live`, nạp bù từ `/api/v1/live/events` rồi nối `/ws/v1/live`. Khi chưa có sự kiện trong lịch sử có sẵn, consumer thử `/api/v1/live/latest`. Consumer tự kết nối lại với thời gian chờ tăng dần. Buffer tối đa 73 mốc giờ. Sự kiện trùng bị bỏ qua. Khi đổi session, vòng lặp hoặc gặp khoảng trống chưa bù được, consumer bắt đầu đoạn lịch sử mới. Dự báo cần 25 mốc liên tục của trạm để tính lag 24h, và PM2.5 tại thời điểm gốc.

Dashboard lấy snapshot mỗi 4 giây. Dự báo tại giờ t được so với quan trắc đúng giờ t+1. Chỉ giữ dự báo trả về khi batch gốc còn hiện hành. MAE trực tuyến chỉ dùng các cặp đã có số đo thực tế trong cửa sổ đang chọn với đúng phiên bản mô hình. Sau khi gateway khởi động lại, lịch sử quan trắc được nạp bù và các cặp sai số mới tích lũy dần.

## Huấn luyện và đánh giá

Chạy ở thư mục gốc sau khi cài dependencies. Mỗi lệnh chỉ thay artifact và metadata trong mô-đun tương ứng.

```sh
python -m models.random_forest.train
python -m models.voting.train
python -m models.stacking.train
```

Pipeline tải ZIP gốc về `data/uci.zip`, kiểm tra SHA-256 và dùng toàn bộ 12 trạm. Với từng trạm, dựng lưới giờ, mã hóa thời gian theo chu kỳ, lag 1/2/3/6/12/24 giờ, rolling mean/std 3/6/12/24 giờ, và one-hot trạm. Rolling kết thúc tại t−1. Tập huấn luyện và luồng trực tuyến gọi cùng hàm trong `shared/features.py`. Những hàng thiếu PM2.5 hiện tại hoặc nhãn thật t+1 được loại khỏi tập có giám sát. Các đặc trưng số thiếu dùng trung vị học từ dữ liệu fit của từng pipeline.

Chia tập theo **giờ của nhãn t+1**. Train đến hết 2015 (290.024 mẫu), validation từ tháng 1 đến tháng 8/2016 (68.176 mẫu), test từ tháng 9/2016 đến hết tháng 2/2017 (50.692 mẫu). Chọn mặc định theo RMSE validation, sau đó huấn luyện lại trên train + validation và đánh giá trên test. Với Stacking, base learners học trên phần đầu của mỗi tập fit, Ridge học dự báo ngoài mẫu của bốn tháng cuối tập đó.

| Phương pháp | RMSE validation | MAE test | RMSE test | R² test |
| --- | ---: | ---: | ---: | ---: |
| Random Forest (mặc định) | 16,536 | 10,620 | 21,031 | 0,95488 |
| Voting | 16,777 | 10,510 | 20,887 | 0,95550 |
| Stacking | 16,911 | 10,616 | 20,942 | 0,95526 |

MAE và RMSE tính theo µg/m³. Baseline giữ nguyên PM2.5 tại t có RMSE test 22,904 µg/m³. Metadata của mỗi mô-đun cũng lưu baseline dùng lag 1 và kết quả theo từng trạm. Kết quả kiểm thử đo trên thời gian giữ riêng. Simulator phát lại chính bộ UCI nên sai số trực tuyến ở các thời điểm đã dùng để train có thể khác kết quả kiểm thử.

## Triển khai Render

[Blueprint trên Render](https://dashboard.render.com/blueprint/exs-dcf7las0916s73a5uitg) đồng bộ nhánh `main`. File `render.yaml` khai báo một Python Web Service Free, tên `hmnc-da3-rt-api`, trong môi trường Production của project **HMNC_DA3_RT**. Uvicorn chạy một worker để giữ buffer realtime nhất quán. Dashboard dùng trực tiếp các tệp trong `frontend/`.

Để phát hành trọng số mới, chạy lệnh train của mô-đun cần cập nhật, kiểm tra kết quả và commit artifact cùng metadata của mô-đun đó. Render triển khai lại Web Service và nạp các artifact từ Git. Sau khi tiến trình khởi động lại, consumer nạp bù lịch sử quan trắc.

| Biến | Công dụng |
| --- | --- |
| `OBSERVATION_HTTP_URL` | Origin của simulator, mặc định là dịch vụ trong đề |
| `DEFAULT_MODEL` | Mô hình mặc định, ban đầu là `random_forest` |
| `CORS_ORIGINS` | Các origin có quyền đọc API qua trình duyệt, ngăn cách bằng dấu phẩy |

## Nguồn

- Song Chen (2017), *Beijing Multi-Site Air Quality*, UCI Machine Learning Repository, CC BY 4.0. Dữ liệu đã được chuẩn hóa tên cột và chuyển thành đặc trưng theo giờ. [Bộ dữ liệu và giấy phép](https://archive.ics.uci.edu/dataset/501/beijing+multi+site+air+quality+data) · [DOI](https://doi.org/10.24432/C5RK5G)
- Dịch vụ phát lại quan trắc Bắc Kinh. [Tài liệu API](https://beijing-observation-simulator.onrender.com/docs)
- Ảnh Bắc Kinh trên giao diện là ảnh minh họa được tạo bằng AI. Font DM Sans phân phối theo SIL Open Font License trong `frontend/assets/FONT-LICENSE.txt`.
