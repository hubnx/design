<Frame name="Coffee shop logo" w={1000} h={1000} flex="col" p={36} bg="#1D1512">
  <Frame name="Roaster card" w="fill" h="fill" rounded={48} flex="col" p={36} gap={24} justify="between" items="center" bg="#F5EDE2">
    <Frame name="Lockup ⇄" w="fill" h="fill" flex="col" items="center" justify="center" gap={32}>
      <Frame name="Coffee emblem" w={200} h={200} rounded={999} flex="col" items="center" justify="center" bg="#1D1512" stroke="#D47A3A" strokeWidth={8}>
        <Vector name="Coffee bean" w={104} h={124} bg="#E8C190" fillRule="evenodd" d="M52 8C84 8 98 32 98 62C98 92 84 116 52 116C20 116 6 92 6 62C6 32 20 8 52 8Z M57 18C40 38 40 50 52 62C64 74 64 86 47 106L55 108C72 86 72 72 60 60C48 48 48 38 65 20Z" />
      </Frame>
      <Frame name="Brand block" w="fill" h="hug" flex="col" items="center" justify="center" gap={10}>
        <Text name="Brand name" w="fill" textAlign="center" size={76} font="Poppins" weight={800} letterSpacing="4%" lineHeight="98%" color="#1D1512">COPPER KETTLE</Text>
        <Text name="Category" w="fill" textAlign="center" size={28} font="Titillium Web" weight={700} letterSpacing="24%" color="#9A4512">COFFEE ROASTERS</Text>
      </Frame>
    </Frame>
    <Frame name="Roaster footer" w="fill" h="hug" flex="row" justify="between" items="center" px={28} py={14} rounded={16} bg="#1D1512">
      <Text name="Method?" size={18} font="Titillium Web" weight={700} letterSpacing="14%" color="#E8C190">SMALL-BATCH DRUM ROASTED</Text>
      <Text name="Origin" size={18} font="Titillium Web" weight={700} letterSpacing="14%" color="#F5EDE2">SEATTLE · SINCE 2016</Text>
    </Frame>
  </Frame>
</Frame>
