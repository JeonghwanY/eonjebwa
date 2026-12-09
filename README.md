# 모임날

후보 날짜를 등록해 링크를 공유하면, 친구들이 로그인 없이 가능한 날을 투표할 수 있습니다. 날짜별로 참석 가능한 사람 수와 닉네임이 표시됩니다. 투표를 제출한 브라우저에서 같은 링크를 다시 열면 선택을 수정할 수 있습니다.

## 로컬 실행

Node.js 22.13 이상이 필요합니다. 별도 패키지를 설치하지 않아도 실행할 수 있습니다.

```sh
npm run dev
npm test
```

브라우저에서 [http://127.0.0.1:8787](http://127.0.0.1:8787)을 엽니다. 로컬 투표는 `.local/moimnal.sqlite`에 저장됩니다. 참가자 두 명을 확인하려면 공유 링크를 일반 창과 시크릿 창에 각각 열어 보세요.

## GitHub에서 Cloudflare로 자동 배포

1. Cloudflare에 로그인한 뒤 D1 데이터베이스를 만듭니다. 같은 이름의 데이터베이스를 이미 만들었다면 해당 데이터베이스의 ID를 사용하세요.

   ```sh
   npx --yes wrangler@4 login
   npx --yes wrangler@4 d1 create moimnal --location apac
   ```

2. 생성 결과의 `database_id`를 [wrangler.jsonc](wrangler.jsonc)의 `00000000-0000-0000-0000-000000000000` 자리에 넣고 스키마를 적용합니다.

   ```sh
   npx --yes wrangler@4 d1 migrations apply DB --remote
   ```

3. GitHub에 빈 저장소를 만든 뒤 소스를 올립니다. 아래의 `YOUR-ACCOUNT`와 `YOUR-REPO`를 실제 값으로 바꾸세요.

   ```sh
   git init -b main
   git add .gitignore README.md package.json wrangler.jsonc migrations public scripts src
   git commit -m "Build shared date polling app"
   git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPO.git
   git push -u origin main
   ```

4. Cloudflare 대시보드의 **Workers & Pages → Create application → GitHub**에서 해당 저장소를 선택하고 아래 설정으로 배포합니다. 이미 `moimnal` Worker가 있다면 해당 Worker의 **Settings → Build**에서 저장소를 연결합니다.

   | 설정 | 값 |
   | --- | --- |
   | Worker 이름 | `moimnal` |
   | Production branch | `main` |
   | Build command | `npm test` |
   | Deploy command | `npx --yes wrangler@4 deploy` |

5. 배포 화면에 표시된 `workers.dev` URL에서 투표를 만들고 다른 브라우저로 공유 링크를 열어 확인합니다. 이후 `main`에 푸시하면 자동으로 배포됩니다. 나중에 스키마 변경을 추가할 경우 해당 코드를 배포하기 전에 원격 마이그레이션을 적용하세요.

[Workers Git 연동](https://developers.cloudflare.com/workers/ci-cd/builds/) · [D1 마이그레이션](https://developers.cloudflare.com/d1/reference/migrations/)
