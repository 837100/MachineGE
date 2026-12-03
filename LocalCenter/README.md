# LocalCenter

피트니스 센터의 회원 등록·수정·검색과 4자리 회원번호 출석 확인을 위한 크로스플랫폼 데스크톱 앱입니다. 화면은 Electron/React, 로컬 저장소는 PostgreSQL을 사용합니다. 앱은 `127.0.0.1`, `localhost`, `::1`에만 연결하며 회원정보를 외부 서버로 전송하지 않습니다.

## 주요 기능

- 회원번호(앞자리 0 포함 4자리), 이름, 연락처, 이용 시작일·종료일 관리
- 회원번호 조회 시 유효 회원 환영 메시지와 남은 이용일 표시
- 유효 회원은 하루 한 번 출석 기록 저장; 같은 날 재조회 시 이미 출석 처리된 사실 표시
- 검색, 만료 회원 표시, 회원 삭제 시 관련 출석 기록 함께 삭제
- 회원 데이터는 PostgreSQL에 저장되며 앱이 테이블과 인덱스를 자동 준비
- PostgreSQL 암호를 OS 보호 저장소에서 암호화할 수 있으면 암호화하여 보관

## 준비 사항

PostgreSQL 서버는 앱에 포함되어 있지 않으므로 각 PC에 PostgreSQL을 설치하고 로컬에서 실행해야 합니다. PostgreSQL 공식 설치 안내:

- Windows/macOS: <https://www.postgresql.org/download/>
- Linux: 배포판의 PostgreSQL 패키지 관리자를 사용하세요.

PostgreSQL에서 앱 전용 로그인과 데이터베이스를 만듭니다. 아래 비밀번호 예시를 실제 비밀번호로 바꾼 뒤 실행하고, 앱 연결 화면에 동일한 값을 입력하세요.

```sql
CREATE ROLE localcenter_app LOGIN PASSWORD '실제_강력한_비밀번호';
CREATE DATABASE localcenter OWNER localcenter_app;
```

`psql` 또는 PostgreSQL 관리 도구로 SQL을 실행하면 됩니다. Linux에서 기본 `postgres` 관리자 계정을 사용하는 설치는 `sudo -u postgres psql`로 접속할 수 있습니다. Windows는 설치된 SQL Shell (psql)을, macOS는 설치 환경에 맞는 `psql`을 사용하세요. PostgreSQL이 루프백 인터페이스에서 연결을 받도록 설정하고 외부 네트워크에 데이터베이스 포트를 공개하지 마세요.

## 개발 실행

Node.js 22 이상과 npm이 필요합니다.

```sh
npm ci
npm run dev
```

최초 실행 화면에서 `127.0.0.1`, 포트 `5432`, 데이터베이스 `localcenter`, 사용자 `localcenter_app` 및 PostgreSQL 비밀번호를 입력합니다. 기존 회원 테이블이 없으면 연결할 때 생성됩니다.

## 데스크톱 앱 빌드

현재 운영체제에서 빌드:

```sh
npm run package
```

특정 운영체제 대상 빌드:

```sh
npm run package:win
npm run package:mac
npm run package:linux
```

macOS, Windows, Linux용 설치 파일은 각 운영체제 환경에서 빌드·검증하는 것을 권장합니다. 이 패키지는 Electron 앱을 포함하며 PostgreSQL 서버 설치 파일은 포함하지 않습니다.

## 테스트

```sh
npm test
```
