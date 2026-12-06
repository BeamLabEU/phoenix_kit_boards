defmodule PhoenixKitBoards.Web.CSP do
  @moduledoc """
  The host's Content-Security-Policy nonce for the module's inline scripts
  (the runtime hooks of `RuntimeHooks` and `BoardsPanel`, the offline loader
  of `BoardLive`).

  Core keeps the page's nonces in `PhoenixKitWeb.CSP` (the plug stores them
  for the request process, `on_mount` for a LiveView whose live session
  carries them). With no `csp_nonce_assign_key` configured it knows none,
  `nonce/1` is `nil`, and HEEx renders no attribute.

  A nonce the host passes itself (`script_nonce` of the panel,
  `:script_csp_nonce` of the board page, `nonce` of `RuntimeHooks.scripts/1`)
  wins: `script_nonce/1` is that value, else what core knows.
  """

  @doc """
  The nonce of the current page for `kind`, or `nil` when the host set none.
  """
  @spec nonce(:script | :style) :: String.t() | nil
  def nonce(kind) when kind in [:script, :style] do
    case PhoenixKitWeb.CSP.nonce(kind) do
      nonce when is_binary(nonce) and nonce != "" -> nonce
      _ -> nil
    end
  end

  @doc """
  The script nonce to render: the one the host passed, else the page's.

  An empty string counts as none: `nonce=""` matches nothing under a policy.
  """
  @spec script_nonce(term()) :: String.t() | nil
  def script_nonce(given) when is_binary(given) and given != "", do: given
  def script_nonce(_given), do: nonce(:script)
end
