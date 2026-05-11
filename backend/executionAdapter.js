export function createPaperExecutionAdapter() {
  return {
    enabled: false,
    async placeOrder(orderIntent) {
      return {
        accepted: false,
        mode: "paper-disabled",
        orderIntent,
        message: "Real trading is disabled in v1. This adapter only records future order intent."
      };
    }
  };
}
