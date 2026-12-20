<Frame name="Badge logo" w={1000} h={1000} flex="col" p={36} bg="#FBF5E6">
  <Frame name="Badge shell" w="fill" h="fill" rounded={120} flex="col" p={20} bg="#1C312C" stroke="#B84A27" strokeWidth={10}>
    <Frame name="Badge inner ⇄" w="fill" h="fill" rounded={96} flex="col" p={36} gap={24} items="center" justify="center" bg="#1C312C" stroke="#F2C97D" strokeWidth={3}>
      <Frame name="Mountain emblem" w={200} h={124} flex="col" items="center" justify="center" gap={10}>
        <Vector name="Mountain peaks" w={196} h={96} bg="#F2C97D" fillRule="evenodd" d="M8 88L74 8L114 52L142 24L188 88Z M74 24L56 50L69 44L76 54L90 42Z M142 36L130 52L140 48L152 54Z" />
        <Frame name="Star trio?" w="hug" h="hug" flex="row" gap={14} items="center">
          <Star name="Left star" points={5} innerRadius={0.45} w={16} h={16} bg="#F2C97D" />
          <Star name="Center star" points={5} innerRadius={0.45} w={16} h={16} bg="#F2C97D" />
          <Star name="Right star" points={5} innerRadius={0.45} w={16} h={16} bg="#F2C97D" />
        </Frame>
      </Frame>
      <Frame name="Title stack" w="fill" h="hug" flex="col" items="center" justify="center" gap={14}>
        <Text name="Brand name" w="fill" textAlign="center" size={124} font="Bebas Neue" weight={400} letterSpacing="6%" lineHeight="92%" color="#FBF5E6">NORTHRIDGE</Text>
        <Frame name="Ribbon" w="hug" h="hug" px={32} py={10} rounded={999} bg="#B84A27">
          <Text name="Category" size={24} font="Montserrat" weight={700} letterSpacing="16%" color="#FBF5E6">TRAIL &amp; PACK CO.</Text>
        </Frame>
        <Text name="Origin?" w="fill" textAlign="center" size={20} font="Montserrat" weight={700} letterSpacing="18%" color="#F2C97D">CASCADE RANGE · EST. 1994</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
