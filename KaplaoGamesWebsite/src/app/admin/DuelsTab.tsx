"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";

const RANKS = ["F", "E", "D", "C", "B", "A", "S"] as const;
type DuelRank = (typeof RANKS)[number];

interface DuelMapRow {
  id: string;
  title: string;
  description: string;
  rank: DuelRank;
  rankOrder: number;
  isActive: boolean;
  createdAt: string;
}

interface DuelHostStatus {
  online: boolean;
  activeHosts: number;
  availableSlots: number;
}

interface DuelMatchRow {
  id: string;
  playerAEmail: string;
  playerANickname: string;
  playerBEmail: string;
  playerBNickname: string;
  status: string;
  scoreA: number;
  scoreB: number;
  winnerEmail: string | null;
  finishReason: string | null;
  createdAt: string;
}

export function DuelsTab({ token }: { token: string }) {
  const [loading, setLoading] = useState(false);
  const [maps, setMaps] = useState<DuelMapRow[]>([]);
  const [hostStatus, setHostStatus] = useState<DuelHostStatus>({
    online: false,
    activeHosts: 0,
    availableSlots: 0,
  });
  const [recentMatches, setRecentMatches] = useState<DuelMatchRow[]>([]);
  const [rankFilter, setRankFilter] = useState<string>("ALL");

  // Upload form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [rank, setRank] = useState<DuelRank>("C");
  const [isActive, setIsActive] = useState(true);
  const [levelJson, setLevelJson] = useState("");
  const [fileName, setFileName] = useState("");
  const [uploading, setUploading] = useState(false);

  const authHeaders = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : undefined),
    [token]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/duels/maps", {
        cache: "no-store",
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to load duel maps.");
      }
      setMaps(Array.isArray(data.maps) ? data.maps : []);
      setHostStatus(
        data.hostStatus ?? { online: false, activeHosts: 0, availableSlots: 0 }
      );
      setRecentMatches(Array.isArray(data.recentMatches) ? data.recentMatches : []);
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Failed to load duels data.");
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.(json|kaplao)$/i, ""));
    }
    const text = await file.text();
    setLevelJson(text);
  };

  const handleUpload = async () => {
    if (!title.trim()) {
      message.warning("Введите название карты.");
      return;
    }
    if (!levelJson.trim()) {
      message.warning("Выберите файл уровня (.json / .kaplao).");
      return;
    }
    setUploading(true);
    try {
      const res = await fetch("/api/admin/duels/maps", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          rank,
          isActive,
          levelJson,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Upload failed.");
      }
      if (data.hasFinishTile === false) {
        message.warning(
          "Карта загружена, но в JSON не найден тайл DuelFinish / finish!"
        );
      } else {
        message.success("Карта дуэли успешно загружена.");
      }
      setTitle("");
      setDescription("");
      setLevelJson("");
      setFileName("");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Failed to upload map.");
    } finally {
      setUploading(false);
    }
  };

  const handlePatchMap = async (
    id: string,
    patch: { rank?: DuelRank; isActive?: boolean }
  ) => {
    try {
      const res = await fetch("/api/admin/duels/maps", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Update failed.");
      }
      message.success("Обновлено.");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Failed to update map.");
    }
  };

  const handleDeleteMap = async (id: string) => {
    try {
      const res = await fetch("/api/admin/duels/maps", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          ...(authHeaders ?? {}),
        },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Delete failed.");
      }
      message.success("Карта удалена.");
      await loadData();
    } catch (err) {
      message.error(err instanceof Error ? err.message : "Failed to delete map.");
    }
  };

  const filteredMaps = useMemo(() => {
    if (rankFilter === "ALL") return maps;
    return maps.filter((m) => m.rank === rankFilter);
  }, [maps, rankFilter]);

  const mapColumns: ColumnsType<DuelMapRow> = [
    {
      title: "Ранг",
      dataIndex: "rank",
      width: 100,
      render: (val: DuelRank, record) => (
        <Select
          size="small"
          value={val}
          style={{ width: 72 }}
          onChange={(newRank) => handlePatchMap(record.id, { rank: newRank })}
          options={RANKS.map((r) => ({ label: r, value: r }))}
        />
      ),
    },
    {
      title: "Название",
      dataIndex: "title",
      render: (val: string, record) => (
        <div>
          <Typography.Text strong>{val}</Typography.Text>
          {record.description ? (
            <div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {record.description}
              </Typography.Text>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      title: "Активна",
      dataIndex: "isActive",
      width: 100,
      render: (val: boolean, record) => (
        <Checkbox
          checked={val}
          onChange={(e) =>
            handlePatchMap(record.id, { isActive: e.target.checked })
          }
        />
      ),
    },
    {
      title: "Создана",
      dataIndex: "createdAt",
      width: 170,
      render: (val: string) =>
        val ? new Date(val).toLocaleString() : "—",
    },
    {
      title: "Действия",
      width: 110,
      render: (_, record) => (
        <Popconfirm
          title="Удалить карту дуэли?"
          onConfirm={() => handleDeleteMap(record.id)}
          okText="Удалить"
          cancelText="Отмена"
        >
          <Button danger size="small">
            Удалить
          </Button>
        </Popconfirm>
      ),
    },
  ];

  const matchColumns: ColumnsType<DuelMatchRow> = [
    {
      title: "Игроки",
      render: (_, r) => (
        <span>
          <strong>{r.playerANickname || r.playerAEmail}</strong> vs{" "}
          <strong>{r.playerBNickname || r.playerBEmail}</strong>
        </span>
      ),
    },
    {
      title: "Счёт",
      width: 90,
      render: (_, r) => `${r.scoreA} : ${r.scoreB}`,
    },
    {
      title: "Статус",
      dataIndex: "status",
      width: 120,
      render: (s: string) => (
        <Tag color={s === "completed" ? "green" : s === "cancelled" ? "red" : "blue"}>
          {s}
        </Tag>
      ),
    },
    {
      title: "Победитель",
      dataIndex: "winnerEmail",
      render: (w: string | null, r) => {
        if (!w) return "—";
        if (w.toLowerCase() === r.playerAEmail.toLowerCase()) {
          return r.playerANickname || w;
        }
        return r.playerBNickname || w;
      },
    },
    {
      title: "Причина",
      dataIndex: "finishReason",
      width: 110,
      render: (v: string | null) => v || "—",
    },
    {
      title: "Дата",
      dataIndex: "createdAt",
      width: 170,
      render: (v: string) => (v ? new Date(v).toLocaleString() : "—"),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Alert
        type={hostStatus.online ? "success" : "error"}
        showIcon
        message={
          <Space>
            <span>
              Статус хоста (start_duels.bat):{" "}
              <strong>{hostStatus.online ? "ONLINE" : "OFFLINE"}</strong>
            </span>
            <Tag>Активных хостов: {hostStatus.activeHosts}</Tag>
            <Tag>Свободных слотов: {hostStatus.availableSlots}</Tag>
            <Button size="small" onClick={() => loadData()} loading={loading}>
              Обновить
            </Button>
          </Space>
        }
      />

      <Card title="Загрузить карту для дуэлей" size="small">
        <Space direction="vertical" style={{ width: "100%" }} size="middle">
          <Space wrap>
            <input
              type="file"
              accept=".json,.kaplao"
              onChange={handleFileChange}
            />
            {fileName ? <Tag color="blue">{fileName}</Tag> : null}
          </Space>
          <Space wrap style={{ width: "100%" }}>
            <Input
              placeholder="Название карты"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ width: 240 }}
            />
            <Select
              value={rank}
              onChange={(v) => setRank(v)}
              style={{ width: 100 }}
              options={RANKS.map((r) => ({ label: `Ранг ${r}`, value: r }))}
            />
            <Input
              placeholder="Описание (опционально)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ width: 280 }}
            />
            <Checkbox
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            >
              Активна
            </Checkbox>
            <Button
              type="primary"
              onClick={handleUpload}
              loading={uploading}
            >
              Загрузить карту
            </Button>
          </Space>
        </Space>
      </Card>

      <Card
        title={`Карты дуэлей (${filteredMaps.length})`}
        size="small"
        extra={
          <Space wrap>
            <Button
              size="small"
              type={rankFilter === "ALL" ? "primary" : "default"}
              onClick={() => setRankFilter("ALL")}
            >
              All
            </Button>
            {RANKS.map((r) => (
              <Button
                key={r}
                size="small"
                type={rankFilter === r ? "primary" : "default"}
                onClick={() => setRankFilter(r)}
              >
                {r}
              </Button>
            ))}
          </Space>
        }
      >
        <Table
          rowKey="id"
          loading={loading}
          dataSource={filteredMaps}
          columns={mapColumns}
          pagination={{ pageSize: 15 }}
          size="small"
        />
      </Card>

      <Card title="Последние матчи дуэлей" size="small">
        <Table
          rowKey="id"
          loading={loading}
          dataSource={recentMatches}
          columns={matchColumns}
          pagination={{ pageSize: 10 }}
          size="small"
        />
      </Card>
    </Space>
  );
}
