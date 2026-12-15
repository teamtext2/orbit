# Spac2 Orbit

**Spac2 Orbit** là mạng xã hội phong cách X (Twitter) thuộc hệ sinh thái **Spac2**, thiết kế dạng **Single Page Application (SPA)** siêu nhẹ, chuyển tab tức thì và chạy trên hạ tầng **Cloudflare Workers + D1 + R2**.

## Kiến trúc & Chia sẻ phiên đăng nhập

1. **Một trung tâm tài khoản duy nhất (`/cloud/account/`)**:
   - Người dùng đăng nhập/đăng ký tại `/cloud/account/login` và quản lý tên/ảnh đại diện tại `/cloud/account/profile`.
   - Phiên đăng nhập (`auth_token`, `spac2_jwt`, `spac2_user`, `user-profile`) được lưu đồng bộ qua `localStorage` và `cookie` (`Domain=.spac2.com; path=/; SameSite=Lax`), nên khi vào `/orbit/` người dùng đã tự động đăng nhập sẵn.
2. **Cloudflare Worker (`orbit/api/cloudflare/worker/worker.js`)**:
   - Xác thực **Spac2 HS256 JWT** bằng WebCrypto (`SPAC2_JWT_SECRET` khớp với `api/config.py`).
   - Tự động đồng bộ và đánh index tài khoản vào **D1** (`POST /api/auth/sync`) ngay lần đầu truy cập Orbit.
   - Lưu trữ bài viết, bình luận, lượt thích, đăng lại, theo dõi, chặn, thông báo trên **Cloudflare D1** với đầy đủ index.
   - Lưu trữ ảnh/video trên **Cloudflare R2** (`POST /api/media/upload`, `GET /media/*`).

---

## Cấu trúc thư mục

```text
orbit/
├── index.html                          # SPA Shell
├── css/
│   └── main.css                        # Giao diện Mobile + Desktop Responsive
├── js/
│   └── main.js                         # SPA Router, Spac2 Session Sync, API Client
├── README.md                           # Hướng dẫn triển khai
└── api/
    └── cloudflare/
        └── worker/
            ├── worker.js               # Cloudflare Worker API chính
            ├── schema.sql              # D1 Schema + Indexes
            └── wrangler.toml           # Cấu hình D1, R2, CORS
```

---

## Hướng dẫn triển khai Cloudflare (D1 + R2 + Worker)

### 1. Tạo D1 Database (Worker tự động tạo bảng & Index)

```bash
cd orbit/api/cloudflare/worker
npx wrangler d1 create spac2-orbit-db
```

Copy `database_id` vừa tạo vào file `wrangler.toml`. Bạn **không cần** chạy `schema.sql` thủ công vì `worker.js` sẽ tự động tạo toàn bộ 8 bảng và index ngay lần gọi đầu tiên (file `schema.sql` vẫn được giữ để tham khảo).

### 2. Tạo R2 Bucket lưu ảnh/video

```bash
npx wrangler r2 bucket create spac2-orbit-media
```

### 3. Cấu hình Secret JWT dùng chung với Spac2

Đặt `SPAC2_JWT_SECRET` **giống hệt** giá trị trong `api/config.py` (hoặc `.env` của backend Spac2):

```bash
npx wrangler secret put SPAC2_JWT_SECRET
```

### 4. Deploy Worker

```bash
npx wrangler deploy
```

Sau khi deploy xong, `WORKER_URL` trong `orbit/js/main.js` đã trỏ sẵn tới `https://api.orbit.spac2.com`, hoặc test nhanh trên trình duyệt bằng cách chạy:

```js
localStorage.setItem('orbit_worker_url', 'https://<your-worker-subdomain>.workers.dev');
```
