-- Reset sandi semua user jadi <namadepan>123, setara migration-script/passwordChange.js.
--
-- Hash bcrypt sudah dihitung di laptop (cost 10, sama dengan createUser),
-- jadi server hanya menjalankan UPDATE biasa — tidak membebani CPU cPanel.
--
-- Dicocokkan lewat nama depan Pegawai di server, bukan lewat id: id user
-- berubah setiap kali pipeline migrasi dijalankan ulang. Nama depan diambil
-- dengan aturan yang sama dengan skripnya: kata pertama, huruf kecil, buang
-- selain huruf/angka. Pegawai tanpa nama -> "user123".
--
-- PERHATIAN: semua sandi tertimpa, termasuk yang sudah diganti pemiliknya.
-- Sandi lama disimpan dulu di benefita._backup_sandi_20261211.

BEGIN;

CREATE TABLE IF NOT EXISTS benefita._backup_sandi_20261211 AS
  SELECT id, email, password, now() AS dicadangkan FROM benefita."User";

CREATE TEMP TABLE sandi_baru (depan text PRIMARY KEY, hash text NOT NULL) ON COMMIT DROP;
INSERT INTO sandi_baru (depan, hash) VALUES
  ('acepi', '$2b$10$Xe4.EFFWF6SmBUjavKQceeN3ZrADyHh4rLBMADacZ8jpq2I7r4zPW'),
  ('ae', '$2b$10$ijZZvHfy/ni.GhRmsEPtq.caOP2Gbr3/oGFsIEHhbB74vj6seTAM6'),
  ('affan', '$2b$10$RHFUWt3vEUZczseU/59Iu.tXNWFfdFOfhJaY3QMfxTYDDlf5kTqdm'),
  ('afifah', '$2b$10$3j3iZFku/7oz4Czt3P66e.X9psgwVmrMNMIcm11AtNIq.ME65JQ.q'),
  ('ageng', '$2b$10$KFDNufRglbAJug8.DAd6V./lETl5UiKHUMXMZMJYDNXcytTfD6ChS'),
  ('ahmad', '$2b$10$KbDbccAOrS9Si1aPCjAaU.biQRl2YPEywYEnZRs2RD628b6cpqdsa'),
  ('ani', '$2b$10$EcA54Gz9qxWy39c55KbWm.riHfUpu4AGniARxhQ4bxxYpyqWenwOu'),
  ('ari', '$2b$10$EqCjdnsNvyJvibP0hIBn5ecwV6aSjeFJc/augZsgLTaVNGlXDGqZW'),
  ('asmeldi', '$2b$10$j9Zlg.2vvgRIVCm.OeyCqe93JzYbEANJfBW8smG1j8HUNa/PmfzPm'),
  ('axel', '$2b$10$Nkz40Y2pjLOcmadBE7r/AOylULyFhBSNBuEt9sodfDoYF69MnmzMu'),
  ('biyan', '$2b$10$u9uLd/lYooJcLdQ3zQpsdOxvi/l1RKBcofNyHazbwT/b5d61XRzsq'),
  ('budi', '$2b$10$lM5UgsO1MtBPfN.3KVXz0el6m1IjNaGiXinIpCrtbPY3et.kGMRKK'),
  ('calvin', '$2b$10$lPEWa34o2U9SYvLnMgVXJ.r4P/04Tt8XPg6uaAeFwErals4EFap8O'),
  ('contoh', '$2b$10$Re5zUkC.tKmAE3.ziaXHQeKLWWJczK486SXtuDpgIVGE1XCSy9X/.'),
  ('dewi', '$2b$10$AhycMyErP9hbEySC7kf3vOI9JTYzJf5h86WBl/6m/MdE8f4/jm3vi'),
  ('dody', '$2b$10$3clbEm4vQjXCe.BVN55PWui3pVgY.drq7XTiPf0w/VuRWhRVe5Q3C'),
  ('ekho', '$2b$10$nHmKn5lnIEdiQzPgZsavtOpp.XLhzxMyIo4uTa7nOLcF5536D.SF6'),
  ('endang', '$2b$10$.v8zaNrWRlTUeFj4Clgmm.UxHDDUNcK9YNULj/HH8T/ScgIe8dvX.'),
  ('eni', '$2b$10$qSCSLidpwAaBJEOTz8sZNuAy1v6aQh4K2jpYHE2l9aPW93AqsRLye'),
  ('euis', '$2b$10$.oah8BuD4DAngdvat8oKZuBfT31RAEuZii1gd7r67NGdvlIy3eg6y'),
  ('exel', '$2b$10$diVJIFN5DMFiAm1ggSalkuwnOkZcvvduM7DU4JwvTeibbdzqfLnHy'),
  ('gempita', '$2b$10$vQsHJ1O1NGhYQvJhTiebMuEdtPCEJBG3UqBnoBN4TMJ0ok2sxE8wu'),
  ('ghifari', '$2b$10$VL3Mr1UuRoq3416sTh720OgDXSQFx5s7u8l9qp9jJSoEp.DqyGYbK'),
  ('habibie', '$2b$10$jqmAKJEKebRMf.P7G6JYDuSVWbkiCaEFBc73xEfzGxOz6d3mKqy2S'),
  ('halimah', '$2b$10$CWUnzIOgzyjQVbGQHK2laOijWn5Hh9ulAC7SS2v2ZS7f3YV/SgZQy'),
  ('herlina', '$2b$10$P5qB69MSBss6V9aGAO8CDuBajoZOml5dvT81TyKAUr5Yn/837hcqu'),
  ('heru', '$2b$10$hr.2H5rw2SlWqmkNY1UyGuU71n7g8qoRatqdebbymp1eWtJbbB5we'),
  ('ihzan', '$2b$10$A65ouVW/GS663YZs4i/Ac.gyqp1G4O4eX35yRLgLa.pXXaWYX2U3W'),
  ('iqbal', '$2b$10$zRai.AFbPMuYpfpBYCMDiOpH5jAlMdXSgo99zbZG1aHOY2KJZxByW'),
  ('jeane', '$2b$10$tJuRnd0NOSp2DdxjrtOL.OKFwdNYr/XkS1HpFvmZUGIgKd5f/r0KO'),
  ('lely', '$2b$10$JRrpNY02KKhGoQKz1NejGuFybINFhLBaROA9MtLtoGp4Ofo8m4PlO'),
  ('liana', '$2b$10$jQXWgxXN5nGgCEIsibs7Qus7L2j2XJUo0.QaqKeeK7hLXOkvLZ0qG'),
  ('marwati', '$2b$10$ABUHV0jTQj8tp0kmNgJI/ud.Dxi.xXAgIf/.At8lgVlvO8uJyvmfe'),
  ('milda', '$2b$10$yGjrWt9vpuLiYjhpE4PJAeklGrwJb9N97AILpadAlUHlIIXHr9JNG'),
  ('moch', '$2b$10$12vcL4ecjOcyVqw/YNUNveoCJvPCBcqe3Yq4t6VKBj5s795ILIKkq'),
  ('muhammad', '$2b$10$WVXZwZJwH8vyTrGk5jwNc.rk7bpKJ9gWfwN8CWG84W9cG3HxjbYCS'),
  ('mulyadi', '$2b$10$TvnMl1dezZ20OBKP9TpzI.NtzLicyLNHMTtTudOD.ctOOO/yYPYHO'),
  ('nanang', '$2b$10$Ri8qD5sTEe/gDqjW5Ro41ulM8q9N2FZzyyNQTMUg6jcAWtyflYbDe'),
  ('nandik', '$2b$10$waitY9Sc6hr8tXg7t24pwe2rLnR6NFGb8hLAc0mhyVVHes5r9L/Ty'),
  ('nofliyani', '$2b$10$CWdrG/op9F9m.vmwTvmyVeo6qjmENyvKN0fe7FQyq86WOrUbi.1wS'),
  ('nurhidayah', '$2b$10$ioE0jpz8lxxRmIePpXNsEOXVe8aVKLh5tAns6cy6R6LmMHa10TR6.'),
  ('nuriyah', '$2b$10$6PjyfUxOUy/YopONQBBBQuHNY7sV2gZew4x67OXFHYBuRv5T8lOM6'),
  ('nurul', '$2b$10$DEvqib1HYe.qbfi0D0wgvebC4zOT37oA162wPmgBDRP4teP2NbAr.'),
  ('oki', '$2b$10$koe0ZFUsgkh0ML039BItse7Z0DCY18a3wyzMyBl3oTu/yk16Dmc4m'),
  ('radian', '$2b$10$OtFzs7TBBfDtXPGBJw/MeOKMdFbkuRwgLG25s8tKLdQMt8oKfaaPy'),
  ('rara', '$2b$10$92mi3mgKLfJiuc94ppoYgeEpiT2TKZHUW6Ninyix9vHmuxOeloO6O'),
  ('razif', '$2b$10$FhjqFCBkoVnfFVxsneaqVOGljLN5rhof8edDvWTHxH.ypmwHoPZam'),
  ('restu', '$2b$10$TpcLkT5HESptBnLNcDglSusg.qm4PjNyQFUmHN4jpqzR3F20Nyg1W'),
  ('riski', '$2b$10$xRYPuOONgySDblf7F.s.yOlcPT3zphlCfHCc.ehUQJ85vEnk/Eb6.'),
  ('rita', '$2b$10$PJdYqtgms.5Fp4tsUYjT7uu4S0NlGP6FSFan8xByT2MUqbOZ1zXbC'),
  ('rizki', '$2b$10$b9SdoUtWr2VlFrtqqtIlre.NjrK0esMVld8wLJF8f7v2D7LcWFdP6'),
  ('rizkitha', '$2b$10$S14Aol/UnyQY2KeHNRk4wOuFmk7AVkgyvdg9QLQg2XsM8zMAgkegS'),
  ('rizky', '$2b$10$kePzCAcETwiCXqQFd/VuC.xSVJTQfkI9UhtCsr7k/0kotxGzLxv8e'),
  ('roy', '$2b$10$vPLlQy1iuSPjGmaIrqH3aemXlHimYpEPRY.J8gVcCLqZAb4E10DAG'),
  ('salsabila', '$2b$10$qbk3Dl75O7kQMnFA7K247eqtOe3uJN.EBKSxC9gisbEjHcfiCq.Dq'),
  ('samantha', '$2b$10$.CNFZ6mImW0KccFcMziKSOQ86SP990EUlmrqReA3dQP4TrlN4VCsm'),
  ('siti', '$2b$10$ejv16SNF3nemYqloGb67P.DDNhyhnQE9b21xE9t7UcZU.RZCOJmCC'),
  ('supriono', '$2b$10$hyppk78lL2iqtEe1cpmqWuvIb7QhZ.nA/62oD7YxVQeD3UYsfk0nK'),
  ('sylvania', '$2b$10$wQm/bAoLYJ1rb9SLNiY0ce3iVWE/lL04JQKhg5CI6BT6HyUTV6aVK'),
  ('syukraini', '$2b$10$uBA05hFGO7.N.IAzkHEJeOI74cnOODsNNI4AftRkK2XOP.ll0aa3m'),
  ('tari', '$2b$10$CkZbiTEO8aKoWbjNrYX4s.x.Cr.iDJg3LUVTjqwiS3Yc6DBsf4yDu'),
  ('trenaldy', '$2b$10$u7opSIjiJI0bEWSSvxOWvO7gK920VCW/MjgudaEXqDYmuOhXtgp9C'),
  ('tri', '$2b$10$93Nb2Hp.1iKHMBM.guFi8O0Oe1.Hy0Ob9.A6ne8qXxIpCm1NiI6wK'),
  ('user', '$2b$10$.IQOcVS.MymqzqT2RVjr.uXbKqB7xpeajx0JJ7R0lUH84nzyY1MS2'),
  ('widia', '$2b$10$eFErUyrmLQeT8P6uvevL3eCIsQigUQ67fnqRGrxb6s0l5hWYSjqq.'),
  ('wildan', '$2b$10$ESZiS3.IyIGzg0tNB.3FYuWIJc/qNlJZhgaimezE6PmVt/0BdE2Oi'),
  ('yahya', '$2b$10$LIOK54VwIqrlv4tVE8lcguo5ZMdapzfa36X2l3dzXWFl0cioTPVDa'),
  ('yayang', '$2b$10$f0d7Fo5s23mHIBPxppcb4uXtLYMFj/2ij6YGFj1rwGmkRTAqcNAie'),
  ('yogi', '$2b$10$9zQJOuIizCpjn.QM70tIg.vhGgshlCiaBnYXjCn8uoWkEdgbJxhxu');

UPDATE benefita."User" u
   SET password = s.hash
  FROM benefita."Pegawai" g, sandi_baru s
 WHERE g.id = u."pegawaiId"
   AND s.depan = COALESCE(NULLIF(regexp_replace(lower(split_part(btrim(g.nama), ' ', 1)), '[^a-z0-9]', '', 'g'), ''), 'user');

-- Laporan: berapa yang diganti, dan siapa yang TIDAK (nama depannya belum dikenal).
SELECT 'diganti' AS hasil, count(*) FROM benefita."User" u
  JOIN benefita._backup_sandi_20261211 b ON b.id = u.id WHERE b.password <> u.password
UNION ALL
SELECT 'tidak dikenal: ' || g.nama, 1 FROM benefita."User" u JOIN benefita."Pegawai" g ON g.id = u."pegawaiId"
 WHERE NOT EXISTS (SELECT 1 FROM sandi_baru s WHERE s.depan =
   COALESCE(NULLIF(regexp_replace(lower(split_part(btrim(g.nama), ' ', 1)), '[^a-z0-9]', '', 'g'), ''), 'user'));

COMMIT;
