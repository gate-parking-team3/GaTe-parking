import { apiClient } from "./client";
import { historyApi } from "./historyApi";

describe("historyApi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists the user's finished parkings", async () => {
    const get = vi.spyOn(apiClient, "get").mockResolvedValue([]);

    await historyApi.list();
    expect(get).toHaveBeenCalledWith("/history");
  });
});
