# Issue 42: discount for orders over 100

Why: customers with large orders get 10% off (issue #42).

## Scope

```
src/Shop.Domain/Orders/Discount.cs
src/Shop.Domain/Orders/Order.cs
tests/Shop.Domain.Tests/
docs/adr/
```

## Done when
- DiscountTests green; coverage and mutation floors kept.
